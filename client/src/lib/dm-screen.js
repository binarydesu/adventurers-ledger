// The page as a panel of the DM Screen of a 5etools site. The DM Screen shows an address in a frame. The header and the
// menu of the site stand around the frame already, so they only take the place away in it (css/ledger/site.css).
import {IN_SITE} from "./edition.js";

/** Whether the page around this one is the DM Screen. Only a page of the same site lets this one read its address. */
export function inDmScreen (view = window) {
	try {
		return view.parent !== view && /\/dmscreen(\.html)?$/.test(view.parent.location.pathname);
	} catch {
		return false;
	}
}

export function markDmScreen () {
	if (IN_SITE && inDmScreen()) document.documentElement.classList.add("ledger-in-dm-screen");
}
