// The files that the user gave to the hosted edition: the 5etools data of a ZIP file, and homebrew. They are in a
// database of their own, so that nothing here can touch the characters (db.js).
import {STYLES_FILE, isAllowedDataPath} from "../../../../server/data/loader.js";
import {ZipError, listZip, takeFile, unpackText} from "./zip.js";

const DB = "adventurers-ledger-data";
const FILES = "files"; // {name, method, size, bytes}, packed as in the ZIP file
const BREWS = "brews"; // {id, name, text}
/** The finished rules data (built-data.js) lies beside the files, so a new choice deletes it in the same step. No data file has such a name. */
const BUILT = "#built/";
const MAX_PACKED_BYTES = 200 * 1024 * 1024;
const ROOT_RE = /^((?:[^/]+\/)*)class\/index\.json$/;

/** The address that stands for the stored files. No request goes there. */
export const STORED_BASE = "https://stored.invalid/";

const done = req => new Promise((resolve, reject) => {
	req.onsuccess = () => resolve(req.result);
	req.onerror = () => reject(req.error);
});

async function transaction (store, mode, run) {
	const open = indexedDB.open(DB, 1);
	open.onupgradeneeded = () => {
		open.result.createObjectStore(FILES, {keyPath: "name"});
		open.result.createObjectStore(BREWS, {keyPath: "id", autoIncrement: true});
	};
	const db = await done(open);
	try {
		const tx = db.transaction(store, mode);
		const end = new Promise((resolve, reject) => {
			tx.oncomplete = resolve;
			tx.onabort = () => reject(tx.error || new Error("Storage error"));
		});
		end.catch(() => {}); // the caller gets the first error
		const result = await run(tx.objectStore(store));
		await end;
		return result;
	} finally {
		db.close();
	}
}

/**
 * The data files of a 5etools copy in a ZIP file, still packed. The ZIP can have the whole site, with or without a
 * folder around it, or only the folder "data". The style sheet with the colors of the books comes with it. Other files,
 * such as adventures and pictures, stay out.
 */
export async function dataOfZip (blob) {
	const entries = await listZip(blob);
	const root = entries.map(e => ROOT_RE.exec(e.name)?.[1]).filter(r => r !== undefined).sort((a, b) => a.length - b.length)[0];
	if (root === undefined) throw Object.assign(new Error("No 5etools data in the ZIP file"), {code: "zipEmpty"});
	const wanted = entries.filter(e => e.name.startsWith(root) && isAllowedDataPath(e.name.slice(root.length)));
	if (wanted.reduce((n, e) => n + e.packed, 0) > MAX_PACKED_BYTES) throw new ZipError("The data in the ZIP file is too large");
	const files = [];
	const styles = /(^|\/)data\/$/.test(root) && entries.find(e => e.name === root.replace(/data\/$/, STYLES_FILE));
	if (styles) files.push({name: STYLES_FILE, ...await takeFile(blob, styles)});
	for (const entry of wanted) files.push({name: entry.name.slice(root.length), ...await takeFile(blob, entry)});
	return files;
}

/** The new files take the place of all old ones, or nothing changes. */
export const saveFiles = files => transaction(FILES, "readwrite", async s => {
	s.clear();
	for (const f of files) s.put(f);
});

export const clearFiles = () => saveFiles([]);

/** The store for `BuiltData`. */
export const builtRows = {
	read: part => transaction(FILES, "readonly", s => done(s.get(BUILT + part))),
	save: (rows, dropped) => transaction(FILES, "readwrite", async s => {
		for (const part of dropped) s.delete(BUILT + part);
		for (const row of rows) s.put({...row, name: BUILT + row.part});
	}),
	clear: () => transaction(FILES, "readwrite", async s => void s.delete(IDBKeyRange.bound(BUILT, `${BUILT}\uffff`))),
};

/** Takes the place of `fetch` in FetchLoader. */
export async function storedFile (url) {
	const name = decodeURIComponent(new URL(url).pathname.slice(1));
	const row = await transaction(FILES, "readonly", s => done(s.get(name)));
	return row ? {ok: true, status: 200, text: () => unpackText(row)} : {ok: false, status: 404};
}

export const readBrew = id => transaction(BREWS, "readonly", s => done(s.get(id)));
export const listBrews = () => transaction(BREWS, "readonly", s => done(s.getAll()));
/** A stored homebrew file never changes, and a new one gets a new number. So the numbers say which files there are. */
export const brewIds = () => transaction(BREWS, "readonly", s => done(s.getAllKeys()));
/** A change of the homebrew. It sends the same event as a change of the documents (db.js), because a file has both. */
async function changeBrews (action) {
	const result = await transaction(BREWS, "readwrite", s => done(action(s)));
	window.dispatchEvent(new CustomEvent("ledger:saved", {detail: {kinds: ["homebrew"]}}));
	return result;
}
export const saveBrew = brew => changeBrews(s => s.add(brew));
export const deleteBrew = id => changeBrews(s => s.delete(id));
