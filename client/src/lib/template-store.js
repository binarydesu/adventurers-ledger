// Keeps the player's copy of the official character sheet in this browser (IndexedDB). It never goes to the
// server. Storage can be missing (private window, blocked site data): every call then fails quietly.
import {fileStore} from "./file-store.js";

export const TEMPLATE_DATABASE = "ledger-sheet-template";
const template = fileStore(TEMPLATE_DATABASE, "official");

/** The saved file as {name, bytes}, or null. */
export async function loadTemplate () {
	try {
		const saved = await template.get();
		return saved?.bytes instanceof Uint8Array ? saved : null;
	} catch {
		return null;
	}
}

/** Returns false when the browser did not keep the file. */
export async function saveTemplate (value) {
	try {
		await template.put(value);
		return true;
	} catch {
		return false;
	}
}

export async function forgetTemplate () {
	try {
		await template.delete();
	} catch {
		// Nothing is saved then.
	}
}
