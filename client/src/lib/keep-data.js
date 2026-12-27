// Without a server, the characters are only in this browser. This module knows how safe they are there, and it has the
// ways to make them safer: the browser promises to keep them, the user installs the app, and the app writes each change
// to a file in a folder of the user.
import {useSyncExternalStore} from "react";
import {get, storage} from "./api.js";
import {fileStore} from "./file-store.js";

const SAVED_AT = "ledger.savedAt";
const REMIND_DAYS = 30;
/** After a change, the app waits for the next ones. A cloud program copies the file each time, so one minute lies between two files. */
const WAIT_MS = 5000;
const PAUSE_MS = 60_000;

const folderStore = fileStore("ledger-folder", "folder"); // {folder: handle, file: name, at: time of the last file}

let state = {
	savedAt: storage.get(SAVED_AT) || null, // the day of the last file, such as "2026-12-26"
	kept: null, // true when the browser promised to keep the data, null when it cannot promise it
	folder: null, // {name, file, at, trouble}. trouble: "permission" or "write"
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

/** True when there is no file yet, or only an old one. */
export const saveIsDue = (day, now = Date.now()) => !(now - Date.parse(day) < REMIND_DAYS * 86400000);

export function markSaved () {
	const savedAt = new Date().toISOString().slice(0, 10);
	storage.set(SAVED_AT, savedAt);
	change({savedAt});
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

const showFolder = ({folder, file, at}, trouble = null) => change({folder: {name: folder.name, file, at, trouble}});

function plan () {
	if (timer || !state.folder || state.folder.trouble === "permission") return;
	timer = setTimeout(saveToFolder, Math.max(WAIT_MS, lastWrite + PAUSE_MS - Date.now()));
}

/** One write or change of the folder at a time, also from another tab. So the last one has the newest content. */
const locked = work => (navigator.locks ? navigator.locks.request("ledger-folder", work) : work());

async function write (saved) {
	const data = await get("/api/local/backup");
	// A browser that lost its data must not replace a good file with an empty one.
	if (!Object.values(data).some(x => Array.isArray(x) && x.length)) return;
	const file = await saved.folder.getFileHandle(saved.file, {create: true});
	const out = await file.createWritable(); // the old file stays until close()
	try {
		await out.write(JSON.stringify(data, null, "\t"));
		await out.close();
	} catch (e) {
		await out.abort().catch(() => {});
		throw e;
	}
	saved.at = Date.now();
	await folderStore.put(saved);
	markSaved();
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
		const saved = {folder, file: old?.file || `adventurers-ledger-${crypto.randomUUID().slice(0, 4)}.json`, at: null};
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
	window.addEventListener("ledger:saved", () => {
		if (!asked && !state.kept) askToKeep();
		asked = true;
		plan();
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
