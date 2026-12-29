// The documents of the static edition. It looks like the store of the server (server/store.js), so that the API of the
// server can use it. One request runs at a time. Its changes go to the database together, or not at all.
import {DM_DOCS} from "../../../../shared/dm-docs.js";

const DM_KINDS = DM_DOCS.map(kind => kind.key);
const KINDS = ["characters", "parties", "trash", "tables", "settings", ...DM_KINDS];
const TRIES = 8;

class Collection {
	constructor (kind) {
		this.kind = kind;
		this.docs = new Map();
		this.changed = new Set();
	}

	get (id) {
		return this.docs.get(id) || null;
	}

	all () {
		return [...this.docs.values()];
	}

	/** A party has the time of its last change, for the backup file. `updatedAt` keeps another time. */
	async put (doc, {updatedAt = new Date().toISOString()} = {}) {
		if (this.kind === "parties") doc.updatedAt = updatedAt;
		this.docs.set(doc.id, doc);
		this.changed.add(doc.id);
		return doc;
	}

	async delete (id) {
		if (this.docs.delete(id)) this.changed.add(id);
	}
}

export class TabStore {
	#queue = Promise.resolve();
	#rev = -1;

	/** `live` gets begin() before a request, and commit() or drop() after it. */
	constructor (db, {live = null} = {}) {
		this.db = db;
		this.live = live;
		for (const kind of KINDS) this[kind] = new Collection(kind);
		// The API of the server asks for these. Homebrew and rules come from the 5etools site.
		this.homebrew = {all: () => [], get: () => null};
		this.serverSettings = {data: {}, save: async () => {}};
	}

	/** The view of this store for the API of the server, which has its own meaning of `settings`. */
	forApi () {
		return {
			characters: this.characters, parties: this.parties, trash: this.trash, homebrew: this.homebrew, settings: this.serverSettings,
			...Object.fromEntries(DM_KINDS.map(key => [key, this[key]])),
		};
	}

	/** Runs `fn` as one step. When another tab saved in between, `fn` runs again with the new documents. */
	run (fn) {
		const result = this.#queue.then(() => this.#run(fn));
		this.#queue = result.catch(() => {});
		return result;
	}

	async #run (fn) {
		for (let i = 0; i < TRIES; ++i) {
			await this.#load();
			this.live?.begin();
			try {
				const result = await fn();
				if (await this.#save()) {
					this.live?.commit();
					return result;
				}
			} catch (e) {
				// A failed step can have changed documents in memory. The next one reads them again.
				this.#forget();
				this.live?.drop();
				throw e;
			}
			this.#forget();
			this.live?.drop();
		}
		throw new Error("Another tab changes the data all the time");
	}

	async #load () {
		const {rev, rows} = await this.db.changes(this.#rev);
		for (const {key, doc} of rows) {
			const [kind, id] = key.split("/");
			if (doc) this[kind]?.docs.set(id, doc);
			else this[kind]?.docs.delete(id);
		}
		this.#rev = rev;
	}

	/** False when another tab was faster. */
	async #save () {
		const rows = [];
		for (const kind of KINDS) {
			for (const id of this[kind].changed) rows.push({key: `${kind}/${id}`, ...(this[kind].docs.has(id) ? {doc: this[kind].docs.get(id)} : {})});
		}
		if (!rows.length) return true;
		const rev = await this.db.commit(this.#rev, rows);
		if (rev === null) return false;
		this.#rev = rev;
		for (const kind of KINDS) this[kind].changed.clear();
		return true;
	}

	#forget () {
		this.#rev = -1;
		for (const kind of KINDS) {
			this[kind].docs.clear();
			this[kind].changed.clear();
		}
	}
}
