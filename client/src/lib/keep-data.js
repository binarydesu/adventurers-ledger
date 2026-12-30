// Without a server, the characters are only in this browser. This module knows how safe they are there, and it has the
// ways to make them safer: the browser promises to keep them, the user installs the app, and the app writes each change
// to a file in a folder of the user.
import {useSyncExternalStore} from "react";
import {gameData} from "@backend";
import {DM_DOCS} from "@shared/dm-docs.js";
import {storage} from "./api.js";
import {hasDocuments, lacksHomebrew, readBackup, readFolderBackup, readHomebrewFile} from "./backup-file.js";
import {downloadJson} from "./download.js";
import {fileStore} from "./file-store.js";
import {homebrewFile, olderFile} from "./folder-files.js";

const SAVED_AT = "ledger.savedAt";
const UNSAVED_SINCE = "ledger.unsavedSince";
/** The documents that a file has. A table of another DM also saves rows, and no file has them. */
const KINDS_IN_FILE = new Set(["homebrew", "characters", "parties", ...DM_DOCS.map(kind => kind.key)]);
/** After a change, the app waits for the next ones. A cloud program copies the file each time, so one minute lies between two files. */
const WAIT_MS = 5000;
const PAUSE_MS = 60_000;

const folderStore = fileStore("ledger-folder", "folder"); // {folder: handle, file: name, at: time of the last file, brewMark}

let state = {
	savedAt: storage.get(SAVED_AT), // the day of the last file, such as "2026-12-26"
	unsavedSince: storage.get(UNSAVED_SINCE), // see save-due.js
	kept: null, // true when the browser promised to keep the data, null when it cannot promise it
	folder: null, // {name, file, at, trouble, noHomebrew}. trouble: "permission" or "write"
	install: null, // the event of the browser that can install the app
	installed: false,
};
const listeners = new Set();
const change = patch => {
	state = {...state, ...patch};
	for (const f of listeners) f();
};
const subscribe = f => {
	listeners.add(f);
	return () => listeners.delete(f);
};
export const useKeepData = () => useSyncExternalStore(subscribe, () => state);

// ---------- Files ----------

/** Other tabs of this browser write the same two values. */
const readSaved = () => change({savedAt: storage.get(SAVED_AT), unsavedSince: storage.get(UNSAVED_SINCE)});

function noteChange () {
	if (typeof storage.get(UNSAVED_SINCE) === "string") return;
	storage.set(UNSAVED_SINCE, new Date().toISOString());
	readSaved();
}

/**
 * Run `save`, which writes a file and gives true, or gives false when there is nothing to write. A change that comes while
 * it runs can be missing in the file, so it counts as not saved.
 */
async function countAsSaved (save) {
	const before = storage.get(UNSAVED_SINCE);
	storage.set(UNSAVED_SINCE, false);
	let saved = false;
	try {
		saved = await save();
	} finally {
		if (saved) storage.set(SAVED_AT, new Date().toISOString().slice(0, 10));
		else if (before !== false) storage.set(UNSAVED_SINCE, before);
		readSaved();
	}
}

/** "Save all to a file". Gives false when the homebrew did not fit into the file. */
export async function saveToFile () {
	let file;
	await countAsSaved(async () => {
		file = await readBackup();
		downloadJson(`adventurers-ledger-${new Date().toISOString().slice(0, 10)}.json`, file);
		return true;
	});
	return !lacksHomebrew(file);
}

// ---------- The promise of the browser ----------

/** Chrome and Safari decide on their own. Firefox asks the user. */
export async function askToKeep () {
	try {
		change({kept: await navigator.storage.persist()});
	} catch {
		// An old browser, or a page without HTTPS.
	}
	return state.kept;
}

// ---------- The app on the device ----------

/** All browsers of an iPhone or iPad, and Safari on a Mac. They delete the data of a page that nobody uses. */
export const isWebKit = () => typeof window.GestureEvent === "function";
/** An app with its own icon keeps its data. A page in Safari does not. */
export const mayDelete = installed => isWebKit() && !installed;
export const isTouch = () => navigator.maxTouchPoints > 0;

export async function install () {
	const event = state.install;
	change({install: null}); // the browser takes each event only once
	await event.prompt();
}

// ---------- The file in a folder ----------

export const canUseFolder = () => typeof window.showDirectoryPicker === "function";

const RIGHT = {mode: "readwrite"};
let timer = null;
let lastWrite = 0;

const showFolder = ({folder, file, at, noHomebrew = false}, trouble = null) => change({folder: {name: folder.name, file, at, trouble, noHomebrew}});

function plan () {
	if (timer || !state.folder || state.folder.trouble === "permission") return;
	timer = setTimeout(saveToFolder, Math.max(WAIT_MS, lastWrite + PAUSE_MS - Date.now()));
}

/** One write or change of the folder at a time, also from another tab. So the last one has the newest content. */
const locked = work => (navigator.locks ? navigator.locks.request("ledger-folder", work) : work());

async function writeFile (folder, name, content) {
	const file = await folder.getFileHandle(name, {create: true});
	const out = await file.createWritable(); // the old file stays until close()
	try {
		await out.write(content);
		await out.close();
	} catch (e) {
		await out.abort().catch(() => {});
		throw e;
	}
}

const asText = data => JSON.stringify(data, null, "\t");

/** Keep the last file of an earlier day under the name of its day. Without this file, the new one is still worth saving. */
async function keepOlder ({folder, file, at}) {
	const name = olderFile(file, at);
	if (!name) return;
	try {
		const old = await (await folder.getFileHandle(file)).getFile();
		if (old.size) await writeFile(folder, name, old);
	} catch (e) {
		console.warn(e);
	}
}

/** The homebrew gets a new file only after it changed. Without homebrew, the old file stays. */
async function writeHomebrew (saved) {
	const brewMark = await gameData?.brewMark();
	if (!brewMark || brewMark === saved.brewMark) return;
	const data = await readHomebrewFile();
	saved.noHomebrew = lacksHomebrew(data);
	if (!saved.noHomebrew) await writeFile(saved.folder, homebrewFile(saved.file), asText(data));
	saved.brewMark = brewMark;
	await folderStore.put(saved);
}

async function write (saved) {
	await countAsSaved(async () => {
		const data = await readFolderBackup();
		// A browser that lost its data must not replace a good file with an empty one.
		if (!hasDocuments(data)) return false;
		await keepOlder(saved);
		await writeFile(saved.folder, saved.file, asText(data));
		saved.at = Date.now();
		return true;
	});
	await folderStore.put(saved);
	// The characters come first, so a problem with the homebrew cannot stop them.
	await writeHomebrew(saved);
}

function saveToFolder () {
	clearTimeout(timer);
	timer = null;
	lastWrite = Date.now();
	return locked(async () => {
		const saved = await folderStore.get().catch(() => null);
		if (!saved) return change({folder: null}); // another tab stopped it
		try {
			await write(saved);
			showFolder(saved);
		} catch (e) {
			console.warn(e);
			showFolder(saved, e.name === "NotAllowedError" ? "permission" : "write");
		}
	});
}

/** The user chooses a folder. Each browser has a file of its own in it, so two of them can use the same folder. */
export async function chooseFolder () {
	let folder;
	try {
		folder = await window.showDirectoryPicker({id: "ledger", ...RIGHT});
	} catch (e) {
		if (e.name === "AbortError") return; // the user closed the window
		throw e;
	}
	await locked(async () => {
		const old = await folderStore.get().catch(() => null);
		// In the same folder, the last file of an earlier day is still there and gets its own name.
		const isSame = old ? await folder.isSameEntry(old.folder) : false;
		const file = old?.file || `adventurers-ledger-${crypto.randomUUID().slice(0, 4)}.json`;
		const saved = {folder, file, at: isSame ? old.at : null};
		await folderStore.put(saved);
		showFolder(saved);
	});
	await saveToFolder();
}

/** After a new start, the browser can ask the user again. It does so only after a click. */
export async function resumeFolder () {
	const saved = await folderStore.get().catch(() => null);
	if (saved && await saved.folder.requestPermission(RIGHT) === "granted") await saveToFolder();
}

export async function stopFolder () {
	clearTimeout(timer);
	timer = null;
	await locked(() => folderStore.delete());
	change({folder: null});
}

// ---------- Start ----------

export function startKeeping () {
	const standalone = window.matchMedia("(display-mode: standalone)");
	change({installed: standalone.matches || navigator.standalone === true});
	window.addEventListener("beforeinstallprompt", e => {
		e.preventDefault(); // the app has its own button
		change({install: e});
	});
	window.addEventListener("appinstalled", () => change({install: null, installed: true}));
	navigator.storage?.persisted?.().then(kept => change({kept}), () => {});

	// The database of this browser sends this event after each change (backend/static/db.js).
	let asked = false;
	window.addEventListener("ledger:saved", ({detail}) => {
		if (!detail.kinds.some(kind => KINDS_IN_FILE.has(kind))) return;
		noteChange();
		if (!asked && !state.kept) askToKeep();
		asked = true;
		plan();
	});
	window.addEventListener("storage", ({key}) => {
		if (key === SAVED_AT || key === UNSAVED_SINCE) readSaved();
	});
	// A phone can end a page in the background at any time.
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "hidden" && timer) saveToFolder();
	});
	folderStore.get().then(async saved => {
		if (!saved) return;
		const allowed = await saved.folder.queryPermission(RIGHT) === "granted";
		showFolder(saved, allowed ? null : "permission");
		plan(); // the last changes before the page closed can be missing in the file
	}).catch(() => {});
}
