// What the checks of a character document share: its limits, the error with the place, and the checks of single values.
// The input is untrusted. A check returns the clean value, or it throws a ValidationError.

import {MORE_ABILITIES} from "./engine/more-abilities.js";
import {cleanWeight} from "./engine/own-items.js";
import {MAX_FAVORITES} from "./engine/favorites.js";

export const LIMITS = Object.freeze({
	name: 80,
	text: 20000,
	shortText: 500,
	levels: 20,
	inventory: 500,
	choices: 2000,
	pools: 200,
	poolItems: 200,
	customModifiers: 100,
	customDefenses: 60,
	effects: 40,
	favorites: MAX_FAVORITES,
	effectChanges: 12,
	customResources: 50,
	companions: 12,
	companionNotes: 2000,
	conditions: 30,
	modes: 40,
	actionHidden: 300,
	actionAdded: 100,
	actionId: 300,
	actionWeapons: 200,
	portraitBytes: 350 * 1024,
	documentBytes: 1024 * 1024,
	key: 200,
	// Journal entries and party notes.
	noteTitle: 120,
	noteDate: 40,
	noteText: 10000,
	journalEntries: 200,
	journalTotal: 300000,
});

export class ValidationError extends Error {
	constructor (msg, path) {
		super(`${msg}${path ? ` (${path})` : ""}`);
		this.path = path;
	}
}

export const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

/** The id of an own entry of a character, such as a journal entry or a companion. */
export const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

/** A text that cannot be missing. */
export function requiredStr (v, max, path) {
	if (v == null) throw new ValidationError("required", path);
	if (typeof v !== "string") throw new ValidationError("must be a string", path);
	if (v.length > max) throw new ValidationError(`longer than ${max}`, path);
	return v;
}

export const str = (v, max, path) => (v == null ? null : requiredStr(v, max, path));

/** A weight in lb. with two decimals. */
export function weightOf (v, path) {
	const weight = typeof v === "number" ? cleanWeight(v) : null;
	if (weight === null) throw new ValidationError("must be a weight from 0 to 9999", path);
	return weight;
}

export function int (v, min, max, path, dflt = 0) {
	if (v == null) return dflt;
	if (typeof v !== "number" || !Number.isInteger(v)) throw new ValidationError("must be an integer", path);
	if (v < min || v > max) throw new ValidationError(`out of range ${min}..${max}`, path);
	return v;
}

/** The key of an entry of the data in lower case, or null. */
export function key (v, path) {
	if (v == null) return null;
	if (typeof v !== "string" || v.length > LIMITS.key || /[\u0000-\u001f<>]/.test(v)) throw new ValidationError("invalid key", path);
	return v.toLowerCase();
}

/** Names such as toString or valueOf would hide the members of Object.prototype, and a frozen one refuses them. */
export const isInherited = k => k in Object.prototype || k === "prototype";

/** A value for each additional ability that has one, or null: only a character of a party with this variant gets the field. */
export function moreValues (v, min, max, path) {
	if (v == null) return null;
	if (!isObj(v)) throw new ValidationError("must be an object", path);
	const known = MORE_ABILITIES.filter(a => Object.hasOwn(v, a) && v[a] != null);
	return known.length ? Object.fromEntries(known.map(a => [a, int(v[a], min, max, `${path}.${a}`)])) : null;
}

/** The entries of a list after `check(entry, path)`. A missing list has none. `tooMany` is the message above `max` entries. */
export function checkedList (list, {path, max, tooMany}, check) {
	const entries = list ?? [];
	if (!Array.isArray(entries)) throw new ValidationError("must be an array", path);
	if (entries.length > max) throw new ValidationError(tooMany, path);
	return entries.map((entry, i) => check(entry, `${path}[${i}]`));
}
