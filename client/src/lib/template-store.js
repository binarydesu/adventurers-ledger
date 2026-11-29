// Keeps the player's copy of the official character sheet in this browser (IndexedDB). It never goes to the
// server. Storage can be missing (private window, blocked site data): every call then fails quietly.
const DB = "ledger-sheet-template";
const STORE = "files";
const KEY = "official";

function open () {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DB, 1);
		request.onupgradeneeded = () => request.result.createObjectStore(STORE);
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

async function run (mode, action) {
	const db = await open();
	try {
		return await new Promise((resolve, reject) => {
			const transaction = db.transaction(STORE, mode);
			const request = action(transaction.objectStore(STORE));
			transaction.oncomplete = () => resolve(request.result);
			transaction.onerror = () => reject(transaction.error);
			transaction.onabort = () => reject(transaction.error);
		});
	} finally {
		db.close();
	}
}

/** The saved file as {name, bytes}, or null. */
export async function loadTemplate () {
	try {
		const saved = await run("readonly", store => store.get(KEY));
		return saved?.bytes instanceof Uint8Array ? saved : null;
	} catch {
		return null;
	}
}

/** Returns false when the browser did not keep the file. */
export async function saveTemplate (template) {
	try {
		await run("readwrite", store => store.put(template, KEY));
		return true;
	} catch {
		return false;
	}
}

export async function forgetTemplate () {
	try {
		await run("readwrite", store => store.delete(KEY));
	} catch {
		// Nothing is saved then.
	}
}
