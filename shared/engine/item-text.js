// The text of a magic variant. It has placeholders for the values of the finished item, such as "{=bonusWeapon}" or
// "{=baseName/l}". The text can come from homebrew: a placeholder that nobody knows leaves the text.

import {displayName} from "../util.js";

const MAX_DEPTH = 12;
const PLACEHOLDER = /( ?)\{=([^{}]*)\}/g;

/** The letters after the slash of a placeholder. They count from left to right: "at" makes "An" of "Arrow". */
const MODIFIERS = new Map([
	["a", s => (/^[aeiou]/i.test(s) ? "an" : "a")],
	["l", s => s.toLowerCase()],
	["t", s => displayName(s)],
	["u", s => s.toUpperCase()],
]);

/** `node` is a text, or entries with texts. `values` has the value of each placeholder by its name. */
export function fillPlaceholders (node, values, depth = 0) {
	if (typeof node === "string") return node.replace(PLACEHOLDER, (m, space, body) => {
		const [name, letters = ""] = body.split("/");
		const value = Object.hasOwn(values, name) ? values[name] : null;
		if (typeof value !== "number" && (typeof value !== "string" || !value)) return "";
		return space + [...letters].reduce((s, letter) => MODIFIERS.get(letter)?.(s) ?? s, String(value));
	});
	if (node === null || typeof node !== "object" || depth > MAX_DEPTH) return node;
	if (Array.isArray(node)) return node.map(n => fillPlaceholders(n, values, depth + 1));
	return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, fillPlaceholders(v, values, depth + 1)]));
}
