// How often a species or a feat casts its spells without a spell slot, when the data has another number than the text.
// The data can list a spell without a limit, although the text says "once you cast it, you can't do so again until you
// finish a long rest". This module reads a small set of fixed sentences, like text-uses.js. Another sentence gives nothing.
import {MAX_DEPTH, blocksOf, READING} from "./feature-text.js";
import {lc} from "../util.js";

const REST = "((?:a )?(?:short or long|long) rest)";
const WITH_THIS = "(?: (?:with|using) (?:it|this (?:trait|feat|feature))| (?:in )?this way)?";
/** The name of a spell in a sentence of this module: its tag is gone, and signs that no text has stand around the name. */
const NAMED = /«([^»]{1,80})»/g;
const SPELL_TAG = /\{@spell ([^|}]{1,80})[^}]*\}/g;

/** "Once you cast it with this trait, you can't do so again until you finish a long rest." */
const ONCE = new RegExp(`^once you cast ([^,.]{1,120}?)${WITH_THIS}, you can't (?:cast (?:it|(?:that|the) spell)|do so)${WITH_THIS} again${WITH_THIS} `
	+ `until you finish ${REST}\\.$`);
/** "You can cast the shield spell once with this trait, and you regain the ability to cast it when you finish a long rest." */
const ONCE_AND_REGAIN = new RegExp("\\bcast [^.]*»[^.]* once with this trait\\b[^.]*,? and (?:you )?regain the ability to "
	+ `(?:cast it|do so)${WITH_THIS} (?:when|after) you finish ${REST}(?=\\.$|; )`);
/** The second of two sentences: "You can cast it once without a spell slot. You regain the ability to cast it when …" */
const REGAIN = new RegExp(`^you regain the ability to (?:cast it|do so)${WITH_THIS} when you finish ${REST}\\.$`);

const ONE = /^(?:it|(?:the|that|this) spell)$/;
const ANY = /^(?:either|any|one)(?: of (?:these|those|the))?(?: spells?)?$/;
const NO_LIMIT = /\bunlimited number of times\b|\bat will\b/;

/** "Once you cast either spell, you can't cast that spell again": each spell has its own use. */
const OWN_USE = /\bcan't cast (?:it|(?:that|the) spell)\b/;

const namesIn = line => [...line.matchAll(NAMED)].map(([, name]) => name);

/** Reads one block. `found` gets name -> {rest, isOwn}. `isOwn`: no other spell shares the use. */
function readBlock (lines, found) {
	let last = []; // the spells of the last sentence that names some
	let before = "";
	const limited = lines.filter(line => !NO_LIMIT.test(line)).flatMap(namesIn);
	for (const line of lines) {
		const names = namesIn(line);
		const once = ONCE.exec(line);
		if (once) {
			const [, what, rest] = once;
			const about = names.length ? names : ONE.test(what) ? last.slice(-1) : ANY.test(what) ? limited : [];
			for (const name of about) found.set(name, {rest, isOwn: OWN_USE.test(line)});
		} else if (names.length) {
			const rest = ONCE_AND_REGAIN.exec(line)?.[1];
			if (rest && names.length === 1) found.set(names[0], {rest, isOwn: true});
			last = names;
		} else {
			const rest = REGAIN.exec(line)?.[1];
			if (rest && last.length === 1 && /\bonce\b/.test(before)) found.set(last[0], {rest, isOwn: true});
		}
		before = line;
	}
}

/** A trait in the form of a stat block: a list with "At will:" and "1/day each:" in front of the spells. */
const EACH_DAY = /^(\d)\/day each:?$/i;
function readLists (node, found, depth = 0) {
	if (!node || typeof node !== "object" || depth > MAX_DEPTH) return;
	const [, count] = EACH_DAY.exec(node.name) || [];
	if (count) for (const name of namesIn([node.entry, node.entries].flat().join(" "))) found.set(name, {count: Number(count), rest: "day", isOwn: true});
	for (const child of Object.values(node)) readLists(child, found, depth + 1);
}

/**
 * The spells that a text lets the character cast a number of times for each rest. It is a Map from the name to {per, count, isOwn}.
 * `per` is "daily" or "rest".
 */
export function spellUses (entries) {
	const found = new Map();
	if (!JSON.stringify(entries ?? null).includes("{@spell ")) return found;
	// Each text alone: a tag of homebrew without its end must not reach into the next text.
	const marked = JSON.parse(JSON.stringify(entries), (_, value) => (typeof value === "string" ? value.replace(SPELL_TAG, "«$1»") : value));
	for (const {lines} of blocksOf(null, marked, READING.uses)) readBlock(lines, found);
	readLists(marked, found);
	return new Map([...found].map(([name, {rest, isOwn, count = 1}]) => [lc(name), {per: rest.includes("short") ? "rest" : "daily", count, isOwn}]));
}

/**
 * The uses of a spell in the data, corrected with the text. `isOpen` says that the data has no word about a limit.
 * `perText` is the value of `spellUses` for the spell.
 */
export function correctUses (uses, isOpen, perText) {
	if (!perText) return uses;
	const {per, isOwn, count} = perText;
	if (isOpen) return {per, count, each: true};
	const isOne = uses?.count === 1 && !uses.by && ["daily", "rest"].includes(uses.per);
	const isShorter = isOne && uses.per === "daily" && per === "rest";
	const isShared = isOne && !uses.each && isOwn;
	return isShorter || isShared ? {...uses, ...(isShorter ? {per} : {}), ...(isShared ? {each: true} : {})} : uses;
}
