// Reads the JSON of a Foundry actor. The file is untrusted: every field is read by name, checked for its type and cut
// to a limit.

import {FOUNDRY_FLAG} from "./format.js";

export const lc = s => String(s ?? "").toLowerCase();
export const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
/** Read an own property. Inherited names such as `constructor` never count. */
export const own = (o, k) => (isObj(o) && Object.hasOwn(o, k) ? o[k] : undefined);
export const at = (o, ...path) => path.reduce((cur, k) => own(cur, k), o);

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g;
export const text = (v, max) => (typeof v === "string" ? v.replace(CONTROL, "").slice(0, max) : "");

/** A name as a comparison key: "Heavy Crossbow" and "heavy-crossbow" are the same. Empty text gives an empty key. */
export const nameKey = s => lc(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const NUMBER_TEXT = /^\s*-?\d{1,12}(\.\d+)?\s*$/;

/** A whole number in a range. Numbers and plain numeric strings count. Everything else gives the default. */
export function int (v, min, max, dflt) {
	const n = typeof v === "string" && NUMBER_TEXT.test(v) ? Number(v) : v;
	if (typeof n !== "number" || !Number.isFinite(n)) return dflt;
	return Math.max(min, Math.min(max, Math.trunc(n)));
}

const ENTITIES = {"&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " ", "&#x27;": "'"};

/** HTML from Foundry to plain text. The app never keeps HTML from a file. */
export function htmlToText (html, max = 20000) {
	let s = text(html, max * 3);
	if (!s) return "";
	s = s.replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)\b[^>]*>/gi, "\n").replace(/<[^>]*>/g, "");
	s = s.replace(/&(?:amp|lt|gt|quot|nbsp|#39|#x27);/g, m => ENTITIES[m]);
	// The exporter writes one paragraph per line. A paragraph end gives a line break, so drop the one at the end.
	return s.replace(/\n{3,}/g, "\n\n").replace(/^\n+|\n+$/g, "").slice(0, max);
}

/**
 * The items with a type and a name: {id, type, name, system, flags, rules, book}. `flags` are the ones of this app,
 * `rules` is the rules version and `book` the source in lower case. `system` stays as it is in the file.
 */
export function readItems (rawItems) {
	return rawItems.filter(isObj).map(it => {
		const system = own(it, "system");
		const flags = at(it, "flags", FOUNDRY_FLAG);
		return {
			id: text(own(it, "_id"), 40),
			type: text(own(it, "type"), 30),
			name: text(own(it, "name"), 200).trim(),
			system: isObj(system) ? system : {},
			flags: isObj(flags) ? flags : {},
			rules: text(at(system, "source", "rules"), 10),
			book: lc(text(at(system, "source", "book"), 80)),
		};
	}).filter(it => it.type && it.name);
}
