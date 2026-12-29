// The numbers in the free texts of an NPC. The app changes only fields and save DCs, so a dialog that changes the values of
// an NPC lists the other numbers for the DM. Pure functions.
import {stripTags} from "../util.js";

/** The lists of an NPC with texts (NPC_LISTS in npc.js, which imports more than this file needs). */
const LISTS = ["trait", "action", "bonus", "reaction", "legendary"];
const FIXED = ["type", "style"]; // these keys of an entry have no text

/** The same entries with each text changed by `change`. */
export function mapTexts (node, change) {
	if (typeof node === "string") return change(node);
	if (Array.isArray(node)) return node.map(x => mapTexts(x, change));
	if (node === null || typeof node !== "object") return node;
	return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, FIXED.includes(k) ? v : mapTexts(v, change)]));
}

const BEFORE_RE = /(?:\{@actSave [^{}]*\}|\bsave(?: DC)?(?: is| of)?)\s*$/i;
const AFTER_RE = /^\s*(?:[A-Z][a-z]+(?:,? or |, | ))*(?:saving throw|save)/i;

/** A text with each save DC changed by `change`. The DC of a check or of an escape is no save DC. */
export const mapSaveDcs = (str, change) => str.replace(/\{@dc (\d{1,2})((?:\|[^{}]*)?)\}/g, (tag, dc, rest, at) => {
	const end = at + tag.length;
	const isSave = BEFORE_RE.test(str.slice(Math.max(0, at - 40), at)) || AFTER_RE.test(str.slice(end, end + 90));
	return isSave ? `{@dc ${change(Number(dc))}${rest}}` : tag;
});

/** The save DCs in entries of a stat block, each one once. */
export function saveDcs (entries) {
	const out = new Set();
	mapTexts(entries, str => mapSaveDcs(str, dc => {
		out.add(dc);
		return dc;
	}));
	return [...out];
}

/** The free text of an entry. An attack with fields has the text behind its damage. */
export const freeText = x => (x.attack ? x.attack.extra : x.entries);

// Dice, a DC, a bonus, an armor class, damage and hit points. A distance or a time does not belong to the strength of an NPC.
const NUMBER_RE = /\d+d\d+|\bDC \d|(?:^|[\s(])[+−-]\d|\b(?:AC|armor class)\D{0,8}\d|\d (?:\w+ ){0,2}damage\b|\d (?:temporary )?hit points?\b/i;
/** The sentences of a text as the stat block shows them: "{@hit 5}" is "+5". */
const sentences = str => stripTags(str.replace(/\{@hit (\d+)\}/g, "+$1")).replace(/\s+/g, " ").trim().split(/(?<=[.!?]) (?=[^a-z])/);

/**
 * The free texts of an NPC with numbers: only the sentences that have one. `skipSaveDcs` is for a dialog that has a row of
 * its own for each save DC.
 * @returns {{name: string, text: string}[]}
 */
export function textsWithNumbers (npc, {skipSaveDcs = false} = {}) {
	return LISTS.flatMap(key => npc[key]).map(x => {
		const found = [];
		mapTexts(freeText(x), str => {
			const counted = skipSaveDcs ? sentences(mapSaveDcs(str, () => "X")) : null;
			sentences(str).forEach((sentence, i) => NUMBER_RE.test(counted ? counted[i] : sentence) && found.push(sentence));
			return str;
		});
		return {name: x.name, text: found.join(" ").replace(/^[\s,;:.]+/, "")};
	}).filter(x => x.text);
}
