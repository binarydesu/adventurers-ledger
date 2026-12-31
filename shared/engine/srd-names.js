// The free rules (SRD) give some spells and items another name than the books: "Acid Arrow" has the name of its maker
// there. 5etools writes the name of the free rules in the fields `srd` (2014) and `srd52` (2024). The demo of the hosted
// edition has only the free rules, so a character from there gets the names of the books when it comes into this data.
import {entKey} from "../util.js";

const LISTS = ["spells", "items", "baseitems"];
const escaped = text => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** From the key with the name of the free rules to the key of the entry. A key that the data has itself is not in it. */
function bookKeys (idx) {
	const keys = new Map();
	for (const list of LISTS) {
		for (const [key, {srd, srd52, source}] of idx[list]) {
			for (const name of [srd, srd52]) {
				const other = typeof name === "string" ? entKey(name, source) : key;
				if (!LISTS.some(l => idx[l].has(other))) keys.set(other, key);
			}
		}
	}
	return keys;
}

/** The value with each text and each field name changed by `change`. */
function mapTexts (value, change) {
	if (typeof value === "string") return change(value);
	if (Array.isArray(value)) return value.map(v => mapTexts(v, change));
	if (!value || typeof value !== "object") return value;
	return Object.fromEntries(Object.entries(value).map(([key, v]) => [change(key), mapTexts(v, change)]));
}

/**
 * A copy of the character with the names that the data has. A key can stand alone ("acid arrow|phb") or in the name of a
 * counter or of a choice ("spell:acid arrow|phb"), so it is replaced as a part of a text too.
 */
export function withBookNames (char, idx) {
	const keys = bookKeys(idx);
	if (!keys.size) return char;
	const whole = new RegExp(`(^|[:#/;,])(${[...keys.keys()].map(escaped).join("|")})(?=$|[:#/;,])`, "g");
	return mapTexts(char, text => (text.includes("|") ? text.replace(whole, (_, before, key) => before + keys.get(key)) : text));
}
