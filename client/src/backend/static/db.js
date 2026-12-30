// The database of the static edition: rows {key, doc, rev} in the IndexedDB of this browser. Each save gets the next
// revision number. A tab asks for the rows after the revision that it knows, and a save names the revision that it
// started from. So two tabs cannot overwrite each other.
export const LOCAL_USER = "localuser";

const DB = "adventurers-ledger";
const ROWS = "rows";
const REV = "#rev";

const done = req => new Promise((resolve, reject) => {
	req.onsuccess = () => resolve(req.result);
	req.onerror = () => reject(req.error);
});

/** Version 1 had one store with the characters. All steps run in the transaction of the upgrade. */
function upgrade (db, tx, oldVersion) {
	const rows = db.createObjectStore(ROWS, {keyPath: "key"});
	rows.createIndex("rev", "rev");
	rows.put({key: REV, value: 1});
	if (oldVersion !== 1) return;
	tx.objectStore("characters").getAll().onsuccess = e => {
		for (const doc of e.target.result) rows.put({key: `characters/${doc.id}`, rev: 1, doc: {...doc, ownerId: LOCAL_USER, partyId: null}});
		db.deleteObjectStore("characters");
	};
}

export class BrowserDb {
	#db = null;

	#open () {
		this.#db ||= new Promise((resolve, reject) => {
			const req = indexedDB.open(DB, 2);
			req.onupgradeneeded = e => upgrade(req.result, req.transaction, e.oldVersion);
			req.onsuccess = () => {
				// Another tab with a newer version of the app must be able to change the database.
				req.result.onversionchange = () => {
					req.result.close();
					this.#db = null;
				};
				resolve(req.result);
			};
			req.onerror = () => {
				this.#db = null;
				reject(req.error);
			};
		});
		return this.#db;
	}

	async #transaction (mode, run) {
		let tx;
		try {
			tx = (await this.#open()).transaction(ROWS, mode);
		} catch {
			// The browser can close a database at any time, for example on a phone in the background. Then open it again.
			this.#db = null;
			tx = (await this.#open()).transaction(ROWS, mode);
		}
		const end = new Promise((resolve, reject) => {
			tx.oncomplete = resolve;
			tx.onabort = () => reject(tx.error || new Error("Storage error"));
		});
		end.catch(() => {}); // the caller gets the first error
		const result = await run(tx.objectStore(ROWS));
		await end;
		return result;
	}

	/** The rows after a revision, and the revision now. A deleted document is a row without `doc`. */
	changes (since) {
		return this.#transaction("readonly", async s => {
			const [head, rows] = await Promise.all([done(s.get(REV)), done(s.index("rev").getAll(IDBKeyRange.lowerBound(since, true)))]);
			return {rev: head.value, rows};
		});
	}

	/** Save rows on top of the revision `base`. Returns the new revision, or null when another tab was faster. */
	async commit (base, rows) {
		const saved = await this.#transaction("readwrite", async s => {
			if ((await done(s.get(REV))).value !== base) return null;
			const rev = base + 1;
			await Promise.all([...rows.map(r => done(s.put({...r, rev}))), done(s.put({key: REV, value: rev}))]);
			return rev;
		});
		if (saved !== null) {
			const kinds = [...new Set(rows.map(row => row.key.split("/")[0]))];
			window.dispatchEvent(new CustomEvent("ledger:saved", {detail: {kinds}})); // for lib/keep-data.js
		}
		return saved;
	}
}

/** The same in memory, for the demo and for the tests. */
export class MemoryDb {
	constructor () {
		this.rows = new Map();
		this.rev = 1;
	}

	async changes (since) {
		return structuredClone({rev: this.rev, rows: [...this.rows.values()].filter(r => r.rev > since)});
	}

	async commit (base, rows) {
		if (base !== this.rev) return null;
		this.rev++;
		for (const r of structuredClone(rows)) this.rows.set(r.key, {...r, rev: this.rev});
		return this.rev;
	}
}

/** The documents of the demo. `load()` gives the rows of its start. They are gone with the page. */
export class DemoDb extends MemoryDb {
	#ready;

	constructor (load) {
		super();
		this.#ready = load().then(rows => super.commit(this.rev, rows));
		this.#ready.catch(() => {}); // the first request gets the error
	}

	async changes (since) {
		await this.#ready;
		return super.changes(since);
	}

	async commit (base, rows) {
		await this.#ready;
		return super.commit(base, rows);
	}
}
