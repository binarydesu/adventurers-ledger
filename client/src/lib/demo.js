// The demo of the hosted edition: the same page with "?demo" in its address. It has the free rules (SRD), two characters
// and a party (client/demo), if the build has them. The browser loads them only then. The documents of the demo are in
// memory, so each start is the same. What the pages store besides them has a mark in its name (test-page.js), so nothing
// mixes with the data of the user.
import {HAS_DEMO} from "./edition.js";
import {STORAGE_MARK} from "./test-page.js";
import {TEMPLATE_DATABASE} from "./template-store.js";

/**
 * The address of the demo from the folder of the page. It starts with a sheet, because that says the most about the app.
 * Null when the build has no demo. Then no page has a link to it.
 */
export const DEMO_ADDRESS = HAS_DEMO ? "?demo#/c/demo-mara/sheet" : null;

/** Removes what the demo stored in this browser, and goes back to the page without it. */
export async function endDemo () {
	for (const store of [localStorage, sessionStorage]) {
		// `removeItem` puts the mark before the name itself.
		for (const key of Object.keys(store)) if (key.startsWith(STORAGE_MARK)) store.removeItem(key.slice(STORAGE_MARK.length));
	}
	await new Promise(done => {
		const request = indexedDB.deleteDatabase(TEMPLATE_DATABASE);
		request.onsuccess = request.onerror = request.onblocked = done;
	}).catch(() => {}); // without a storage, there is nothing to remove
	window.location.replace(new URL("./#/", window.location.href));
}
