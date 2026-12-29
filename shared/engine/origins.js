// Where something of a character comes from. An origin has a type, and `from` when something else gave it, for example
// a feat that a background gives.

/**
 * The character level at which something was gained, or null when the character does not tell it: an optional feature
 * can come at any level of its Pool, and so can what it gives. A feat has the level of what gave the feat.
 */
export function originLevel (origin) {
	let o = origin;
	while (o?.type === "feat") o = o.from;
	if (o?.type === "species" || o?.type === "background") return 1;
	return o?.type === "class" || o?.type === "subclass" ? o.charLevel ?? null : null;
}

/** Whether something comes from an optional feature with this name, also through a feat or another option. */
export function comesFromOption (origin, name) {
	let o = origin;
	while (o && !(o.type === "optionalfeature" && o.name === name)) o = o.from;
	return Boolean(o);
}

/** Whether the DM gave a feat, or the feat that gave it. */
export function fromExtra (origin) {
	let o = origin;
	while (o?.from) o = o.from;
	return o?.type === "extra";
}
