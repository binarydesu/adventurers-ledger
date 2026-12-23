// The characters of the static edition, in the IndexedDB of this browser.
const DB = "adventurers-ledger";
const CHARACTERS = "characters";

const done = req => new Promise((resolve, reject) => {
	req.onsuccess = () => resolve(req.result);
	req.onerror = () => reject(req.error);
});

export class IndexedDbStore {
	#db = null;

	#open () {
		this.#db ||= new Promise((resolve, reject) => {
			const req = indexedDB.open(DB, 1);
			req.onupgradeneeded = () => req.result.createObjectStore(CHARACTERS, {keyPath: "id"});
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
		const tx = (await this.#open()).transaction(CHARACTERS, mode);
		const end = new Promise((resolve, reject) => {
			tx.oncomplete = resolve;
			tx.onabort = () => reject(tx.error || new Error("Storage error"));
		});
		end.catch(() => {}); // the caller gets the first error
		let result;
		try {
			result = await run(tx.objectStore(CHARACTERS));
		} catch (e) {
			try {
				tx.abort();
			} catch { /* the transaction ended by itself */ }
			throw e;
		}
		await end;
		return result;
	}

	all () {
		return this.#transaction("readonly", s => done(s.getAll()));
	}

	async get (id) {
		return (await this.#transaction("readonly", s => done(s.get(id)))) || null;
	}

	async update (id, change) {
		// Ask the browser not to delete the characters when the disk gets full. The answer changes nothing here.
		navigator.storage?.persist?.().catch(() => {});
		return this.#transaction("readwrite", async s => {
			const next = change((await done(s.get(id))) || null);
			if (next) await done(s.put(next));
		});
	}

	delete (id) {
		return this.#transaction("readwrite", s => done(s.delete(id)));
	}
}
