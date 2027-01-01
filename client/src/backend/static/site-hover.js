// The hover windows of the 5etools site. The texts of the Ledger name the same entries as the pages of the site, so the
// site can show them. All that this file expects of the site is in the table of docs/STATIC.md.

/** The places in the texts that do not name an entry which the site has. They get no window again. */
const missing = new Set();

/** The entry of a tag as the site knows it, or null. */
function entryOf (site, tag, body) {
	try {
		const meta = site.Renderer.utils.getTagMeta(`@${tag}`, body);
		const entry = {
			page: meta.pageHover || meta.page, source: meta.sourceHover || meta.source, hash: meta.hashHover || meta.hash,
			isFauxPage: Boolean(meta.isFauxPage), preloadId: meta.preloadId,
		};
		return entry.page && entry.source && entry.hash ? entry : null;
	} catch {
		return null; // another version of the site does not know the tag
	}
}

/**
 * The window for the entry of a tag, or null when this site has none. `show`, `move` and `leave` follow the mouse. `open`
 * gives a window that stays until the user closes it, and false when the site does not have the entry.
 */
export function siteHover (tag, body, site = globalThis) {
	const windows = site.Renderer?.hover;
	const parts = ["pHandleLinkMouseOver", "handleLinkMouseMove", "handleLinkMouseLeave"];
	if (!parts.every(name => typeof windows?.[name] === "function")) return null;
	const entry = entryOf(site, tag, body);
	if (!entry) return null;
	const id = [entry.page, entry.source, entry.hash].join("|");

	/** The site reads the place of the window from `target`. In an event of React, that can be the element before. */
	const at = (e, target) => ({
		target, view: site, clientX: e.clientX, clientY: e.clientY,
		shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey,
	});
	const over = async (e, element, more) => {
		if (missing.has(id)) return false;
		try {
			// Without "isAllowRedirect", the site shows the entry that the text names, and not the one of the other rules version.
			await windows.pHandleLinkMouseOver(at(e, element), element, {isSpecifiedLinkData: true, ...entry, ...more});
			return true;
		} catch {
			missing.add(id);
			element.style.cursor = "";
			return false;
		}
	};
	const leave = (e, element) => windows.handleLinkMouseLeave(at(e, element), element);
	return {
		show: (e, element) => over(e, element),
		move: (e, element) => windows.handleLinkMouseMove(at(e, element), element),
		leave,
		open: (e, element) => {
			// The window that follows the mouse goes first. With the Shift key, the site would keep it.
			leave({...at(e, element), shiftKey: false}, element);
			return over({...at(e, element), ctrlKey: false, metaKey: false}, element, {isForceOpenPermanent: true});
		},
	};
}
