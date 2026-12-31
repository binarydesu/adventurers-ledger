// What the parts of the data build need to know of a single entry: its key, its rules version and the fields that stay.

import {lc} from "../../shared/util.js";

/** "name|source" of an entry, and also of what a `_copy` names. */
export const nameSource = e => `${lc(e.name)}|${lc(e.source)}`;

const STRIP_PROPS = new Set([
	"page", "otherSources", "referenceSources", "additionalSources", "hasFluff", "hasFluffImages", "fluff",
	"soundClip", "lootTables", "hasToken", "tokenCredit", "tokenCustom", "altArt", "foundryImg", "foundryTokenScale",
	"optionalfeatures", "dbg_isCopied", "_isCopy", "isReprinted", "heightAndWeight", "age",
]);
// A text in "age" is the age of a weapon ("modern"): the shop and the weapon list use it. A species has an object.
const isKept = (key, value) => !STRIP_PROPS.has(key) || (key === "age" && typeof value === "string");

/** An entry without the fields that the app does not use. */
export function strip (ent) {
	if (!ent || typeof ent !== "object") return ent;
	return Object.fromEntries(Object.entries(ent).filter(([key, value]) => isKept(key, value)));
}
