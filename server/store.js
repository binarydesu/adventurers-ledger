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

class Collection {
	constructor (dir) {
		this.dir = dir;
		this.docs = new Map();
		this.queues = new Map();
	}

	async load () {
		await fs.mkdir(this.dir, {recursive: true, mode: 0o700});
		for (const f of await fs.readdir(this.dir)) {
			if (!f.endsWith(".json")) continue;
			const id = f.slice(0, -5);
			if (!isId(id)) continue;
			try {
				this.docs.set(id, JSON.parse(await fs.readFile(path.join(this.dir, f), "utf8")));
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

	async put (doc) {
		if (!isId(doc.id)) throw new Error("invalid id");
		this.docs.set(doc.id, doc);
		const file = path.join(this.dir, `${doc.id}.json`);
		const prev = this.queues.get(doc.id) || Promise.resolve();
		const next = prev.then(() => atomicWrite(file, JSON.stringify(this.docs.get(doc.id) ?? doc))).catch(e => console.error(`[store] write ${doc.id}: ${e.message}`));
		this.queues.set(doc.id, next);
		await next;
		return doc;
	}

	/** `after`: the file stays until this promise ends, for a document that moves to another collection. */
	async delete (id, {after = null} = {}) {
		if (!isId(id)) return;
		this.docs.delete(id);
		const prev = this.queues.get(id) || Promise.resolve();
		const next = prev.then(() => after).then(() => fs.rm(path.join(this.dir, `${id}.json`), {force: true}));
		this.queues.set(id, next);
		await next;
	}
}

class SingleFile {
	constructor (file, dflt) {
		this.file = file;
		this.data = dflt;
		this.queue = Promise.resolve();
		this.timer = null;
	}

	async load () {
		try {
			this.data = JSON.parse(await fs.readFile(this.file, "utf8"));
		} catch { /* default */ }
	}

	save () {
		this.queue = this.queue.then(() => atomicWrite(this.file, JSON.stringify(this.data))).catch(e => console.error(`[store] write ${path.basename(this.file)}: ${e.message}`));
		return this.queue;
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
		this.sessions = new SingleFile(path.join(root, "sessions.json"), {sessions: {}});
		this.settings = new SingleFile(path.join(root, "settings.json"), {});
	}

	async init () {
		await fs.mkdir(this.root, {recursive: true, mode: 0o700});
		try {
			fsSync.chmodSync(this.root, 0o700);
		} catch { /* best effort (e.g. Windows) */ }
		await Promise.all([this.characters.load(), this.parties.load(), this.homebrew.load(), this.trash.load(), ...DM_DOCS.map(({key}) => this[key].load()), this.users.load(), this.sessions.load(), this.settings.load()]);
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
