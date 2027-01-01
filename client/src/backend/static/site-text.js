// The texts of spells, items and other entries as the 5etools site shows them. The Ledger gives only the name and the source
// of an entry. The site shows its own entry, so no text from a party or a character gets into the page this way. All that this
// file expects of the site is in the table of docs/STATIC.md.

/** The page of the site for a kind of entry. */
const PAGES = {
	spell: "spells.html", item: "items.html", feat: "feats.html", optionalfeature: "optionalfeatures.html", background: "backgrounds.html",
	race: "races.html", condition: "conditionsdiseases.html",
};
const KIND_OF_PAGE = new Map(Object.entries(PAGES).map(([kind, page]) => [page, kind]));

/** Whether the site around this page can show the text of this kind of entry. */
export const hasSiteText = (kind, site = globalThis) => Object.hasOwn(PAGES, kind) && Boolean(
	site.UrlUtil?.URL_TO_HASH_BUILDER?.[PAGES[kind]] && site.DataLoader?.pCacheAndGet && site.Renderer?.hover?.getHoverContent_stats
);

/** The element with the text of an entry, or null when this site does not have it. */
export async function siteText (kind, {name, source}, site = globalThis) {
	if (!hasSiteText(kind, site)) return null;
	const page = PAGES[kind];
	const hashOf = site.UrlUtil.URL_TO_HASH_BUILDER[page];
	try {
		const entry = await site.DataLoader.pCacheAndGet(page, source, hashOf({name, source}), {isSilent: true});
		if (!entry) return null;
		const element = site.Renderer.hover.getHoverContent_stats(page, entry);
		// A link to another page of the site must not take the user away from the Ledger.
		for (const link of element.querySelectorAll("a[href]")) Object.assign(link, {target: "_blank", rel: "noopener noreferrer"});
		return element;
	} catch {
		return null;
	}
}

/**
 * The roll behind an element of such a text: {expression, kind}, or null when the element is no roll or the site must ask
 * something first.
 */
export function rollOf (element) {
	const packed = element?.closest?.("[data-packed-dice]")?.getAttribute("data-packed-dice");
	if (!packed) return null;
	try {
		const {type, subType, toRoll, context, prompt} = JSON.parse(packed);
		if (type !== "dice" || prompt || typeof toRoll !== "string" || !/^[\dd+\-*/() ]+$/i.test(toRoll)) return null;
		return {expression: toRoll.replace(/\s/g, ""), kind: subType === "damage" ? "damage" : context?.type === "hit" ? "attack" : "other"};
	} catch {
		return null;
	}
}

function decoded (hash) {
	try {
		return decodeURIComponent(hash);
	} catch {
		return ""; // a % that is no code
	}
}

/**
 * The entry behind a link in such a text: {kind, name, source} with small letters, or null for a page that the Ledger does
 * not have. `leave` closes the hover window of the link.
 */
export function linkOf (element, site = globalThis) {
	const link = element?.closest?.("a[data-vet-hash]");
	const kind = link && KIND_OF_PAGE.get(link.getAttribute("data-vet-page"));
	if (!kind) return null;
	const [name, source] = decoded(link.getAttribute("data-vet-hash")).split("_");
	return name && source ? {kind, name, source, leave: event => site.Renderer?.hover?.handleLinkMouseLeave?.(event, link)} : null;
}
