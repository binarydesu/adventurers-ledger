// What the hosted edition keeps besides the characters: the data files of the ZIP, still packed, and the homebrew files.
// It is a database of its own, so that the one with the characters (db.js) is the same in both editions.
const DB = "adventurers-ledger-source";
const FILES = "files";
const BREWS = "brews";

const done = req => new Promise((resolve, reject) => {
	req.onsuccess = () => resolve(req.result);
	req.onerror = () => reject(req.error);
});

let db = null;
function open () {
	db ||= (() => {
		const req = indexedDB.open(DB, 1);
		req.onupgradeneeded = () => {
			req.result.createObjectStore(FILES, {keyPath: "path"});
			req.result.createObjectStore(BREWS, {keyPath: "id", autoIncrement: true});
		};
		return done(req);
	})().catch(e => {
		db = null;
		throw e;
	});
	return db;
}

/** One transaction: all of it counts, or nothing. */
async function transaction (store, mode, run) {
	const tx = (await open()).transaction(store, mode);
	const end = new Promise((resolve, reject) => {
		tx.oncomplete = resolve;
		tx.onabort = () => reject(tx.error || new Error("Storage error"));
	});
	const result = run(tx.objectStore(store));
	const value = result ? done(result) : null;
	value?.catch(() => {}); // the end of the transaction has the error
	await end;
	return value;
}

export const readFile = path => transaction(FILES, "readonly", s => s.get(path));

/** Replace all data files. An empty list deletes them. */
export const putFiles = files => transaction(FILES, "readwrite", s => {
	s.clear();
	for (const f of files) s.put(f);
});

/** [{id, name, text}] */
export const readBrews = () => transaction(BREWS, "readonly", s => s.getAll());
export const addBrews = brews => transaction(BREWS, "readwrite", s => {
	for (const {name, text} of brews) s.add({name, text});
});
export const removeBrew = id => transaction(BREWS, "readwrite", s => {
	s.delete(id);
});
