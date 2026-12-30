// The numbers in the texts of a companion that depend on its owner: the attack bonus, the damage and the save DC. A text
// such as "Bonus equals your spell attack modifier" becomes the tag "{@hit 7}", so the attacks of a companion are read and
// rolled as those of any other monster. A number that is not completely clear stays as the stat block has it.

import {readCompanionFormula, readPartsAt, sumOf} from "./companion-values.js";
import {sum} from "./numbers.js";

/** The lists of a stat block that have texts. */
export const TEXT_LISTS = ["traits", "actions", "bonus", "reactions", "legendary"];

/** Homebrew writes these tags with a question to the reader, and the words stand in the second part. */
const QUESTION = "$prompt";
const PB_TAG_RE = /\{@variantrule [^}|]*\|[^}|]*\|(proficiency bonus)\}/gi;
/** The attack bonus stands between the kind of the attack and its reach. */
const TO_HIT_RE = /(\{@atkr? [^}]*\})((?:\{@[^}]*\}|[^,{])*?)( to hit\b|, (?:reach|range|\d+ ft))/i;
const TO_HIT_WORDS_RE = /^\s*(?:the attack roll )?(?:bonus )?(?:equals?|is equal to)? *\+? */i;
/** A number, and perhaps where it comes from: "{@hit 5} (Dex + PB)". */
const FIXED_HIT_RE = /^\s*\{@hit [+-]?\d+\}\s*(?:\((?! *[+-])[^()]*\))?\s*$/;
/** Dice in a tag, with their average before it: "7 ({@damage 1d8 + PB})". */
const ROLL_RE = /(\b\d+ (?:(?:\+|plus) PB )?\()?\{@(damage|dice) ([^}|]+)(?:\|([^}|]*))?[^}]*\}/gi;
const DICE_RE = /^(\d*)d(\d+)$/i;
/** These texts have other dice for each size or level. */
const OTHER_DICE_RE = /\(summonSpellLevel|\bdamage increases\b/i;
const DC_TAG_RE = /\{@dc ([^}|]*[a-z][^}|]*)[^}]*\}/gi;
const DC_WORDS_RE = /\bDC (?:equals|equal to|equal|is(?: equal to)?|of|=) (?=\w)/gi;
const SAVE_DC_RE = /\{@dcYourSpellSave[^}]*\}|\byour (?:([a-z]+) )?spell ?(?:casting )?save DC\b( ?[+-] ?\d+\b)?/gi;
const HALF_LEVEL_RE = /\bhalf (?:this|the) spell's level \(round(?:ed)? down\)/gi;

/** The value of an expression such as "3 + PB", or null. */
function valueOf (expression, given) {
	const parts = readCompanionFormula(expression.replace(/summonSpellLevel/g, "the spell's level"));
	return parts && sumOf(parts, given);
}

const signed = n => (n < 0 ? ` - ${-n}` : n > 0 ? ` + ${n}` : "");

/** "1d8 + 4 + summonSpellLevel" and `more` as {roll: "1d8 + 7", average}, or null when a part has no value. */
function rollWith (expression, more, given) {
	const sums = expression.replace(/\bplus\b/gi, "+").trim();
	const terms = [...sums.matchAll(/([+-]?)\s*([^+-]+)/g)].map(m => ({sign: m[1] === "-" ? -1 : 1, text: m[2].trim()}));
	const dice = terms.filter(term => DICE_RE.test(term.text));
	const values = terms.filter(term => !dice.includes(term)).map(term => ({sign: term.sign, value: valueOf(term.text, given)}));
	if (more === null || values.some(x => x.value === null) || dice.some(term => term.sign < 0)) return null;
	const total = more + sum(values.map(x => x.sign * x.value));
	const allDice = dice.map(term => term.text).join(" + ");
	const middle = sum(dice.map(term => DICE_RE.exec(term.text)).map(([, count, faces]) => (Number(count || 1) * (Number(faces) + 1)) / 2));
	return {roll: allDice ? `${allDice}${signed(total)}` : String(total), average: Math.max(0, Math.floor(middle + total))};
}

/** The parts behind a tag, also behind the parenthesis of "7 ({@damage 1d8}) + PB": {parts, end, closes}. */
function partsBehind (text, tagEnd) {
	const inside = readPartsAt(text, tagEnd);
	if (inside.parts.length || text[tagEnd] !== ")") return {...inside, closes: false};
	const outside = readPartsAt(text, tagEnd + 1);
	return outside.parts.length ? {...outside, closes: true} : {parts: [], end: tagEnd, closes: false};
}

function withRolls (text, given) {
	let out = "";
	let done = 0;
	for (const m of text.matchAll(ROLL_RE)) {
		const [tag, average, kind, body, words] = m;
		const expression = body.includes(QUESTION) && words ? words : body;
		const {parts, end, closes} = partsBehind(text, m.index + tag.length);
		// A tag that needs nothing keeps its text.
		if (!parts.length && /^[\d\sd+-]*$/i.test(expression)) continue;
		const result = rollWith(expression, sumOf(parts, given), given);
		if (!result) continue;
		out += `${text.slice(done, m.index)}${average ? `${result.average} (` : ""}{@${kind} ${result.roll}}${closes ? ")" : ""}`;
		done = end + (/^ +(?=\))/.exec(text.slice(end))?.[0].length || 0);
	}
	return out + text.slice(done);
}

function withToHit (text, given) {
	return text.replace(TO_HIT_RE, (all, kind, bonus, after) => {
		if (FIXED_HIT_RE.test(bonus)) return all;
		const formula = bonus
			.replace(/\{@hitYourSpellAttack([^}]*)\}/, (_, words) => words.replace(/ to hit$/i, "").trim() || "your spell attack modifier")
			.replace(/\{@hit ([^}|]+)(?:\|([^}|]*))?[^}]*\}/, (_, body, words) => (body.includes(QUESTION) && words ? words : body))
			.replace(TO_HIT_WORDS_RE, "").replace(/\( *\+ */, "+ (");
		const value = valueOf(formula, given);
		return value === null ? all : `${kind} {@hit ${value}}${after}`;
	});
}

/** "DC equals 10 + PB" and "your spell save DC" with their number. */
function withSaveDc (text, given) {
	// "10 + the spell's level" is usually the level of another spell, for example of one that the creature ends.
	const own = {...given, spellLevel: null};
	const inTags = text.replace(DC_TAG_RE, (all, formula) => {
		const value = valueOf(formula, own);
		return value === null ? all : `{@dc ${value}}`;
	}).replace(/(\bDC (?:equals?|equal to|is) )\{@dcYourSpellSave[^}]*\}/gi, "$1your spell save DC");
	let out = "";
	let done = 0;
	for (const m of inTags.matchAll(DC_WORDS_RE)) {
		const start = m.index + m[0].length;
		const {parts, end} = readPartsAt(inTags, start, {isWhole: true});
		const value = parts.length ? sumOf(parts, own) : null;
		if (value === null) continue;
		// "Dexterity Saving Throw: DC 15", but "The DC equals 15" is a sentence.
		const isShort = /equals? $/i.test(m[0]) && !/\bthe $/i.test(inTags.slice(0, m.index));
		out += isShort ? `${inTags.slice(done, m.index)}{@dc ${value}}` : `${inTags.slice(done, start)}${value}`;
		done = end;
	}
	return (out + inTags.slice(done)).replace(SAVE_DC_RE, (all, className, more = "") => {
		const value = valueOf(`your ${className ? `${className} ` : ""}spell save dc${more}`, own);
		return value === null ? all : `{@dc ${value}}`;
	});
}

/** One text with the numbers of its owner. */
export function valuesInText (text, given) {
	const plain = text.replace(PB_TAG_RE, "$1").replace(/(\{@h\}\s*(?:\d+ )?\(?)\{@dice /, "$1{@damage ");
	const read = withSaveDc(OTHER_DICE_RE.test(text) ? plain : withToHit(withRolls(plain, given), given), given);
	const {spellLevel} = given;
	const out = spellLevel === null ? read
		: read.replace(HALF_LEVEL_RE, words => `${Math.floor(spellLevel / 2)} (${words.replace(/ \((.*)\)$/, ", $1")})`);
	return out === plain ? text : out;
}

/** The same entries with the numbers of the owner in each text. */
export function valuesInEntries (node, given) {
	if (typeof node === "string") return valuesInText(node, given);
	if (Array.isArray(node)) return node.map(x => valuesInEntries(x, given));
	if (node === null || typeof node !== "object") return node;
	return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, key === "type" || key === "style" ? value : valuesInEntries(value, given)]));
}

/**
 * Whether a text of the stat block needs the level of its own spell. The words "the spell's level" alone do not show this:
 * in many texts they are the level of a spell that the creature ends or repels.
 */
export const textsNeedSpellLevel = stat => JSON.stringify(TEXT_LISTS.map(key => stat[key])).includes("summonSpellLevel");
