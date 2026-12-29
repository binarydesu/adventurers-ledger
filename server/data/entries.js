// What the parts of the data build need to know of a single entry: its key, its rules version and the fields that stay.

/** Names and sources do not look at capital letters, as everywhere in 5etools. */
export const lc = s => String(s ?? "").toLowerCase();

/** "name|source" of an entry, and also of what a `_copy` names. */
export const nameSource = e => `${lc(e.name)}|${lc(e.source)}`;

/** The rules version that an entry names itself, or null. */
export function editionOf (ent) {
	if (ent.edition === "one") return "2024";
	if (ent.edition === "classic") return "2014";
	return null;
}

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
