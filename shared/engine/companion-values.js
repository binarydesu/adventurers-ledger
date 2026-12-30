// The armor class and the hit points of a companion whose stat block gives a formula in words, such as "13 plus your Wisdom
// modifier" or "30 + 10 for each spell level above 3". The text can come from homebrew: this file reads it part by part and
// gives no value for a text that it does not understand completely.

import {ABILITIES, abilityMod, crToPb, lc, stripTags} from "../util.js";
import {ABILITY, abilityOf} from "./ability-words.js";
import {TYPES} from "./damage-words.js";
import {FORMULA_LENGTH} from "../monster-stat.js";
import {TEXT_LISTS, textsNeedSpellLevel, valuesInEntries} from "./companion-texts.js";
import {sum} from "./numbers.js";

/** No spell of the rules has a higher level. */
export const MAX_SPELL_LEVEL = 9;
const MAX_VALUE = 9999;

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
	"thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const FACTORS = {half: 0.5, twice: 2, double: 2, triple: 3};
const NUMBER = String.raw`\d+|${NUMBER_WORDS.slice(1).reverse().join("|")}`;
const SPELL_LEVEL = String.raw`(?:the |this |that )?(?:spell(?:'s)? (?:slot )?level|slot level|level of (?:the|this) spell(?: slot)?)`;

const numberOf = word => (/^\d/.test(word) ? Number(word) : NUMBER_WORDS.indexOf(word));

// --- Reading ----------------------------------------------------------------------------------------

/**
 * What a formula multiplies: [pattern, unit]. The first that fits counts, so the longer ones come first.
 * "your" is the owner of the companion, and "the beast's" is the companion itself. "Dexterity modifier" alone can be
 * either, so no pattern has it.
 */
const UNITS = [
	[SPELL_LEVEL, () => ({kind: "spellLevel"})],
	[String.raw`(your )?(?:proficiency bonus|pb\b)`, m => ({kind: "pb", isOwners: Boolean(m[1])})],
	[String.raw`(?:your )?spell save dc`, () => ({kind: "saveDc"})],
	[String.raw`your (?:([a-z]+) )?spell ?(?:casting )?save(?: dc)?\b`, m => ({kind: "saveDc", name: m[1]})],
	[String.raw`your (?:([a-z]+) )?spell ?(?:casting )?attack (?:modifier|bonus|mod\b)`, m => ({kind: "spellAttack", name: m[1]})],
	[String.raw`your spell ?casting (?:ability )?modifier`, () => ({kind: "casting"})],
	[String.raw`your (${ABILITY}) modifier`, m => ({kind: "ownerMod", ability: abilityOf(m[1])})],
	[String.raw`(?:the |its )(?:[a-z][a-z -]*'s? )?(${ABILITY}) modifier`, m => ({kind: "creatureMod", ability: abilityOf(m[1])})],
	[String.raw`your (?:level in this class|class level)`, () => ({kind: "summonerLevel"})],
	[String.raw`your level(?! in| of)|(?:your )?(?:character|total) level`, () => ({kind: "totalLevel"})],
	[String.raw`(?:your )?([a-z][a-z' -]{0,40}?) level(?! of)`, m => ({kind: "classLevel", name: m[1]})],
	[String.raw`your level in (?:the )?([a-z][a-z'-]{0,40})(?: class)?`, m => ({kind: "classLevel", name: m[1]})],
].map(([pattern, unit]) => [new RegExp(pattern, "y"), unit]);

const FACTOR_RE = new RegExp(String.raw`(?:(${NUMBER}) ?(?:times |[x×*] ?)|(half|twice|double|triple) (?:of )?)`, "y");
const ABOVE = String.raw`(?: above (?:level )?(\d+)(?:st|nd|rd|th)?(?: level)?)?`;
const PER_SPELL_LEVEL_RE = new RegExp(String.raw`(${NUMBER}) (?:per|for (?:each|every)) (?:spell|spell slot|slot) level${ABOVE}`, "y");
const PER_UNIT_RE = new RegExp(String.raw`(${NUMBER}) (?:per|for (?:each|every)) (?=[a-z])`, "y");
const NUMBER_RE = new RegExp(String.raw`(${NUMBER})\b`, "y");
const KINDS_RE = /\(([a-z][a-z ,/'-]{0,77}?)( only)?\)/y;
const SIGN_RE = /(\+|-|−|–|plus |minus )/y;
const OR_RE = /(?:, ?)?or |, ?/y;
const OPEN_RE = /[([]/y;
const CLOSE_RE = /[)\]]/y;
/** Notes that change nothing: where the armor comes from, and how many Hit Dice the companion has. */
const NOTE_RE = /\((?:[a-z ]*armou?r|plating|[^()]*\bhit di[ec]e?\b[^()]*)\)/g;
/** The owner in the words of another author. */
const OWNER_RE = /\b(?:(?:the|its|their) )?(?:creator|summoner|master|owner|caregiver)'s /g;

/** Reads a text from left to right. `take` returns the match at the current place and goes behind it, or returns null. */
function reader (text, start = 0) {
	let at = start;
	return {
		take (pattern) {
			pattern.lastIndex = at;
			const match = pattern.exec(text);
			if (!match) return null;
			at = pattern.lastIndex;
			while (text[at] === " ") at++;
			return match;
		},
		isAtEnd: () => at >= text.length,
		place: () => at,
	};
}

function readUnit (from) {
	for (const [pattern, unit] of UNITS) {
		const match = from.take(pattern);
		if (match) return unit(match);
	}
	return null;
}

/** "Ghostly and Putrid only" are two kinds. */
const kindsOf = words => words.split(/,? (?:and|or) |, |\//).map(x => x.trim()).filter(Boolean);

/**
 * A number, for all kinds of the companion or only for some: "20 (Air only) or 30 (Land and Water only)". Without the
 * word "only", as in "10 (Medium or smaller), 20 (Large)", the text must give more than one number.
 */
function readNumbers (from) {
	const options = [];
	let isSure = false;
	do {
		const number = from.take(NUMBER_RE);
		if (!number) return null;
		const kinds = from.take(KINDS_RE);
		if (!kinds) return options.length ? null : {number: numberOf(number[1])};
		isSure ||= Boolean(kinds[2]);
		options.push({number: numberOf(number[1]), kinds: kinds[2] ? kindsOf(kinds[1]) : [kinds[1]]});
	} while (from.take(OR_RE));
	return isSure || options.length > 1 ? {options} : null;
}

/** One part of the sum: {number}, {options}, {factor, unit, above?} or {parts} for parentheses. Null for anything else. */
function readPart (from) {
	if (from.take(OPEN_RE)) {
		const parts = readSum(from);
		return parts && from.take(CLOSE_RE) ? {parts} : null;
	}
	const perLevel = from.take(PER_SPELL_LEVEL_RE);
	if (perLevel) return {factor: numberOf(perLevel[1]), unit: {kind: "spellLevel"}, above: Number(perLevel[2] || 0)};
	const factor = from.take(FACTOR_RE);
	const perUnit = factor ? null : from.take(PER_UNIT_RE);
	const times = factor || perUnit;
	const unit = readUnit(from);
	if (unit) return {factor: times ? FACTORS[times[2]] ?? numberOf(times[1]) : 1, unit};
	return times ? null : readNumbers(from);
}

const signOf = match => (/^(?:\+|plus )$/.test(match[1]) ? 1 : -1);

/** The parts of a sum, each with its sign, up to a text that is no sign. Null when a part is not known. */
function readSum (from) {
	const parts = [];
	let sign = ["", "+"];
	do {
		const part = readPart(from);
		if (!part) return null;
		parts.push({...part, sign: signOf(sign)});
		sign = from.take(SIGN_RE);
	} while (sign);
	return parts;
}

/** The parts of a formula, or null when the text has anything that the app does not know. */
export function readCompanionFormula (raw) {
	// A longer text was cut, so its end is not known.
	if (typeof raw !== "string" || raw.length >= FORMULA_LENGTH) return null;
	const text = lc(stripTags(raw)).replace(/[’‘]/g, "'").replace(NOTE_RE, " ").replace(OWNER_RE, "your ").replace(/\s+/g, " ").trim()
		.replace(/^(?:equals?|is equal)(?: to)? /, "").replace(/ ?\.$/, "");
	const from = reader(text);
	const parts = readSum(from);
	return from.isAtEnd() ? parts : null;
}

/** What can stand behind a number that belongs to a sum: the end of the sentence, or the kind of the damage. */
const BEHIND_SUM_RE = new RegExp(String.raw` *(?:$|[.,;:)]|(?:of )?(?:${TYPES}|damage)\b)`, "y");

/**
 * The part of a sum that stands at `start` in a sentence: {parts, end}. In " plus your Wisdom modifier fire damage" it is
 * the modifier. `isWhole`: the sum begins here and not before `start`. No parts: the sum has only numbers, or it is not clear.
 */
export function readPartsAt (sentence, start, {isWhole = false} = {}) {
	const text = sentence.toLowerCase().replace(/[’‘]/g, "'");
	const from = reader(text, start + /^ */.exec(text.slice(start))[0].length);
	const nothing = {parts: [], end: start};
	const parts = [];
	let end = start;
	let sign = isWhole ? ["", "+"] : from.take(SIGN_RE);
	// The next sum begins at the next tag.
	while (sign && !(parts.length && text[from.place()] === "{")) {
		const part = readPart(from);
		if (!part) return nothing;
		parts.push({...part, sign: signOf(sign)});
		end = start + text.slice(start, from.place()).trimEnd().length;
		sign = from.take(SIGN_RE);
	}
	BEHIND_SUM_RE.lastIndex = end;
	const isClear = parts.at(-1)?.unit || BEHIND_SUM_RE.test(text);
	return isClear && parts.some(part => part.unit) ? {parts, end} : nothing;
}

// --- Values -----------------------------------------------------------------------------------------

/** What the values of a companion need from the sheet of its owner. */
export function companionOwner (sheet) {
	const casters = (sheet.spellcasting?.classes || []).filter(c => ABILITIES.includes(c.ability));
	// With two abilities, nobody knows with which one the character cast the spell.
	const [caster, ...others] = casters.filter((c, i) => casters.findIndex(x => x.ability === c.ability) === i);
	const isSure = caster && !others.length;
	return {
		pb: sheet.pb,
		mod: sheet.mod,
		level: sheet.totalLevel,
		classes: sheet.classes.map(c => ({name: lc(c.name), level: c.level})),
		casting: isSure ? sheet.mod[caster.ability] : null,
		casters: casters.map(c => ({name: lc(c.name), casting: sheet.mod[c.ability], saveDc: c.dc, spellAttack: c.attack})),
		saveDc: isSure ? caster.dc : null,
		spellAttack: isSure ? caster.attack : null,
	};
}

/** Who has the spell attack bonus: the class in the text, or else the class of the companion, or else the only ability of the owner. */
function casterOf (name, stat, owner) {
	const caster = className => owner.casters.find(c => c.name === className);
	return name ? caster(name) : caster(lc(stat.summonedByClass?.split("|")[0])) || owner;
}

/** A monster with a challenge rating and fixed values has a proficiency bonus of its own, also when it travels with a character. */
const isWholeMonster = stat => stat.cr !== null && stat.ac !== null && stat.hp !== null && !stat.summonedByClass && !stat.summonedBySpellLevel;

/** The amount of a unit, or null when the character or the choices of the companion do not give it. */
function amountOf (unit, {stat, owner, spellLevel}) {
	const levelIn = name => owner.classes.find(c => c.name === name)?.level ?? null;
	switch (unit.kind) {
		case "spellLevel": return spellLevel ?? null;
		case "pb": return !unit.isOwners && isWholeMonster(stat) ? crToPb(stat.cr) : owner.pb;
		case "casting":
		case "saveDc":
		case "spellAttack": return casterOf(unit.name, stat, owner)?.[unit.kind] ?? null;
		case "ownerMod": return owner.mod[unit.ability] ?? null;
		case "creatureMod": return abilityMod(stat.abil[ABILITIES.indexOf(unit.ability)]);
		case "totalLevel": return owner.level;
		case "summonerLevel": return stat.summonedByClass ? levelIn(stat.summonedByClass.split("|")[0]) : null;
		case "classLevel": return levelIn(unit.name);
		default: return null;
	}
}

function partValue (part, given) {
	if (part.options) {
		const option = part.options.find(o => o.kinds.includes(given.kind));
		// "+ 2 (Defender only)" is nothing for the others. One of two numbers needs a choice.
		return option?.number ?? (part.options.length === 1 ? 0 : null);
	}
	if (part.parts) return sumOf(part.parts, given);
	if (!part.unit) return part.number;
	const amount = amountOf(part.unit, given);
	if (amount === null) return null;
	const counted = part.above ? Math.max(0, amount - part.above) : amount;
	return Math.floor(part.factor * counted);
}

/** The sum of the parts, or null when one of them has no value. `given` is {stat, owner, spellLevel, kind}. */
export function sumOf (parts, given) {
	const values = parts.map(part => partValue(part, given));
	return values.includes(null) ? null : sum(values.map((value, i) => value * parts[i].sign));
}

const formulasOf = stat => ({
	ac: stat.ac === null ? readCompanionFormula(stat.acText) : null,
	hp: stat.hp === null ? readCompanionFormula(stat.hpSpecial) : null,
});

/**
 * The choices that the formulas of a stat block need: {spellLevels, kinds}. `spellLevels` are the levels at which the
 * spell can be cast, and `kinds` are the kinds of the companion, such as "air" and "land". Empty lists: no choice.
 */
export function companionChoices (stat) {
	const flat = parts => (parts || []).flatMap(part => (part.parts ? flat(part.parts) : [part]));
	const parts = Object.values(formulasOf(stat)).flatMap(flat);
	const levelParts = parts.filter(part => part.unit?.kind === "spellLevel");
	const needsLevel = levelParts.length > 0 || textsNeedSpellLevel(stat);
	const first = Math.min(MAX_SPELL_LEVEL, stat.summonedBySpellLevel || Math.max(1, ...levelParts.map(part => part.above || 1)));
	return {
		spellLevels: needsLevel ? Array.from({length: MAX_SPELL_LEVEL - first + 1}, (_, i) => first + i) : [],
		kinds: [...new Set(parts.flatMap(part => part.options || []).flatMap(option => option.kinds))],
	};
}

/** The choices of the player. Without a level, the lowest one of the spell counts. */
const withDefaults = (stat, picked) => ({
	spellLevel: picked?.spellLevel ?? companionChoices(stat).spellLevels[0] ?? null,
	kind: picked?.kind ?? null,
});

/**
 * The armor class and the hit points of a companion: {ac, hp}. Each is a number, or null when the stat block has no value and
 * the app cannot calculate it. `picked` has the choices of the player: {spellLevel, kind}.
 */
export function companionValues (stat, owner, picked = {}) {
	const formulas = formulasOf(stat);
	const {spellLevel, kind} = withDefaults(stat, picked);
	const value = parts => {
		const n = parts && owner ? sumOf(parts, {stat, owner, spellLevel, kind}) : null;
		return n === null ? null : Math.max(0, Math.min(MAX_VALUE, n));
	};
	return {ac: stat.ac ?? value(formulas.ac), hp: stat.hp ?? value(formulas.hp)};
}

/**
 * The stat block with the calculated values, also in the texts of its traits and actions. The formula of the armor class
 * and the hit points stays behind its value: "16 (13 plus your Wisdom modifier)". A value that the app cannot calculate stays a text.
 */
export function companionStat (stat, owner, picked) {
	const {ac, hp} = companionValues(stat, owner, picked);
	const given = {stat, owner, ...withDefaults(stat, picked)};
	const withValues = list => list.map(x => ({...x, entries: valuesInEntries(x.entries, given)}));
	return {
		...stat,
		...Object.fromEntries(TEXT_LISTS.map(key => [key, withValues(stat[key])])),
		...(stat.ac === null && ac !== null ? {ac, acText: `${ac} (${stat.acText})`} : {}),
		...(stat.hp === null && hp !== null ? {hp, hpSpecial: `(${stat.hpSpecial})`} : {}),
	};
}
