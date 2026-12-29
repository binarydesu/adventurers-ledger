// Small JSON document store: everything lives in memory and is written through to disk atomically
// (write temp file, then rename). Suited to a group-sized installation; no external database needed.

import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {DM_DOCS} from "../shared/dm-docs.js";

const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

export function newId () {
	return crypto.randomUUID().replace(/-/g, "");
}

export function isId (id) {
	return typeof id === "string" && ID_RE.test(id);
}

export async function atomicWrite (file, data) {
	const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
	const fh = await fs.open(tmp, "w", 0o600);
	try {
		await fh.writeFile(data);
		await fh.sync();
	} finally {
		await fh.close();
	}
	await fs.rename(tmp, file);
}

/** A change that is not on the disk. The message goes to the user. */
export class NotSavedError extends Error {
	constructor (cause) {
		super("The server could not save this change. Its disk can be full, or its data folder is not writable.", {cause});
		this.code = "not_saved";
	}
}

/** The caller can wait for something else first. Until then, Node.js must not see an error that nobody catches. */
const forCaller = promise => {
	promise.catch(() => {});
	return promise;
};

/**
 * One step after another. `run` writes, and `back` brings the memory to the state of the disk after an error, unless a
 * later step is waiting: that one writes the whole state again. Returns the new end of the queue, which never rejects,
 * and the result for the caller, which rejects after `back`.
 */
function enqueue (queue, name, run, back) {
	const job = (queue || Promise.resolve()).then(run);
	const end = job.catch(async e => {
		console.error(`[store] write ${name}: ${e.message}`);
		await back();
	});
	return {end, result: forCaller(end.then(() => job).catch(e => {
		throw e instanceof NotSavedError ? e : new NotSavedError(e);
	}))};
}

class Collection {
	constructor (dir) {
		this.dir = dir;
		this.docs = new Map();
		this.queues = new Map();
		this.onDisk = new Set();
		this.unsaved = new Set(); // newer in the memory than on the disk, after an error
	}

	async load () {
		await fs.mkdir(this.dir, {recursive: true, mode: 0o700});
		for (const f of await fs.readdir(this.dir)) {
			if (!f.endsWith(".json")) continue;
			const id = f.slice(0, -5);
			if (!isId(id)) continue;
			try {
				this.docs.set(id, JSON.parse(await fs.readFile(path.join(this.dir, f), "utf8")));
				this.onDisk.add(id);
			} catch (e) {
				console.error(`[store] could not read ${f}: ${e.message}`);
			}
		}
	}

	get (id) {
		return isId(id) ? this.docs.get(id) || null : null;
	}

	all () {
		return [...this.docs.values()];
	}

	#step (id, run) {
		const {end, result} = enqueue(this.queues.get(id), id, run, () => this.#back(id, end));
		this.queues.set(id, end);
		return result;
	}

	/** After a failed write: the user hears that the change is not saved, so the memory must not have it either. */
	async #back (id, end) {
		const latest = () => this.queues.get(id) === end;
		if (!latest()) return;
		let doc = null;
		try {
			doc = JSON.parse(await fs.readFile(path.join(this.dir, `${id}.json`), "utf8"));
		} catch (e) {
			// The whole folder can be away for some time. Only a document that never had a file goes.
			if (e.code !== "ENOENT" || this.onDisk.has(id)) {
				if (latest() && this.docs.has(id)) this.unsaved.add(id);
				return;
			}
		}
		if (!latest()) return;
		if (doc) this.docs.set(id, doc);
		else this.docs.delete(id);
	}

	/** The memory has the document at once. The promise rejects when the disk does not get it. */
	put (doc) {
		const {id} = doc;
		if (!isId(id)) return Promise.reject(new Error("invalid id"));
		this.docs.set(id, doc);
		return forCaller(this.#step(id, async () => {
			await atomicWrite(path.join(this.dir, `${id}.json`), JSON.stringify(this.docs.get(id) ?? doc));
			this.onDisk.add(id);
			this.unsaved.delete(id);
		}).then(() => doc));
	}

	/** `after`: the file stays until this promise ends, for a document that moves to another collection. */
	async delete (id, {after = null} = {}) {
		if (!isId(id)) return;
		if (after) forCaller(after);
		this.docs.delete(id);
		await this.#step(id, async () => {
			await after;
			await fs.rm(path.join(this.dir, `${id}.json`), {force: true});
			this.onDisk.delete(id);
		});
	}
}

class SingleFile {
	/** `memoryFirst`: an error stays in the log, and the memory keeps the change. */
	constructor (file, dflt, {memoryFirst = false} = {}) {
		this.file = file;
		this.memoryFirst = memoryFirst;
		this.data = dflt;
		this.dflt = JSON.stringify(dflt);
		this.onDisk = false;
		this.queue = Promise.resolve();
		this.timer = null;
	}

	async load () {
		try {
			const data = JSON.parse(await fs.readFile(this.file, "utf8"));
			for (const [key, value] of Object.entries(this.data)) {
				const isSameKind = typeof data?.[key] === "object" && Array.isArray(data[key]) === Array.isArray(value);
				if (!isSameKind) throw new Error(`"${key}" is missing`);
			}
			this.data = data;
			this.onDisk = true;
		} catch (e) {
			if (e.code === "ENOENT" || this.memoryFirst) return; // a new installation, or the users only log in again
			// The next save would replace the file, and with it all accounts or settings.
			const advice = "Repair it, or restore it from a backup. The server did not change it.";
			throw new Error(`The file ${this.file} is damaged or not readable (${e.message}). ${advice}`, {cause: e});
		}
	}

	/** Rejects when the disk does not get the file. The memory then has the state of the disk again. */
	save () {
		const {end, result} = enqueue(this.queue, path.basename(this.file), () => atomicWrite(this.file, JSON.stringify(this.data)), async () => {
			if (this.memoryFirst || this.queue !== end) return;
			const text = await fs.readFile(this.file, "utf8").catch(e => (e.code === "ENOENT" && !this.onDisk ? this.dflt : null));
			if (text !== null && this.queue === end) this.data = JSON.parse(text);
		});
		this.queue = end;
		result.then(() => (this.onDisk = true), () => {});
		return this.memoryFirst ? end : result;
	}

	/** Coalesce frequent writes (e.g. session last-seen updates). */
	saveSoon (ms = 5000) {
		if (this.timer) return;
		this.timer = setTimeout(() => {
			this.timer = null;
			this.save();
		}, ms);
		this.timer.unref?.();
	}
}

export class Store {
	constructor (root) {
		this.root = root;
		this.characters = new Collection(path.join(root, "characters"));
		this.parties = new Collection(path.join(root, "parties"));
		this.homebrew = new Collection(path.join(root, "homebrew"));
		this.trash = new Collection(path.join(root, "trash"));
		for (const {key} of DM_DOCS) this[key] = new Collection(path.join(root, key));
		this.users = new SingleFile(path.join(root, "users.json"), {users: []});
		this.sessions = new SingleFile(path.join(root, "sessions.json"), {sessions: {}}, {memoryFirst: true}); // with a full disk, the admin must still get in
		this.settings = new SingleFile(path.join(root, "settings.json"), {});
	}

	async init () {
		await fs.mkdir(this.root, {recursive: true, mode: 0o700});
		try {
			fsSync.chmodSync(this.root, 0o700);
		} catch { /* best effort (e.g. Windows) */ }
		const folders = [this.characters, this.parties, this.homebrew, this.trash, ...DM_DOCS.map(({key}) => this[key])];
		await Promise.all([...folders, this.users, this.sessions, this.settings].map(part => part.load()));
	}

	async flush () {
		if (this.sessions.timer) {
			clearTimeout(this.sessions.timer);
			this.sessions.timer = null;
			await this.sessions.save();
		}
		await Promise.all([this.users.queue, this.sessions.queue, this.settings.queue]);
	}
}
