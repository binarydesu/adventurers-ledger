// What a text says about critical hits and death saves: "you can roll one additional weapon damage die when determining the
// extra damage for a critical hit with a melee attack", "when you roll 18-20 on a Death Saving Throw, you gain the benefit
// of rolling a 20 on it". A sentence with another form gives nothing, because it can have a condition that only the player
// knows.
import {sentenceReader, withoutChoices} from "./feature-text.js";
import {damageTypeName} from "./items.js";
import {numberOf} from "./number-words.js";
import {lc} from "../util.js";

const AT_LEVEL = /^(?:(?:starting|beginning) )?(?:at|from) \d+(?:st|nd|rd|th) level,? /i;
/** "While wearing this ring, " */
const IN_USE = /^(?:while|when) (?:(?:you are|you're) )?(?:wearing|holding|wielding|carrying|attuned to) (?:this|the|these) [a-z' -]{2,40}, /i;
const JOINED = /^(?:in addition|additionally|also|moreover|furthermore), /i;
const COUNT = "one|two|three|four|\\d";
const DICE = `(${COUNT}|an) (?:additional|extra) (?:weapon )?(?:damage )?di(?:e|ce)`;
const ROLL = "you (?:can |may |now )?(?:roll|add) ";
/** Its group has the words about the attack: "a melee weapon", "a weapon or an unarmed strike". */
const WITH = "(?:with|on an attack roll made with) (an? (?:melee |ranged |weapon ){0,2}(?:attack|weapon)"
	+ "(?: with a weapon)?(?: or (?:an )?unarmed strike)?)";
const WHEN_CRITICAL = "when(?:ever)? you (?:(?:score|roll|make|land) a critical hit|critically hit(?: an? (?:creature|target))?)";
const OF_THE_HIT = "(?: when (?:determining|calculating|rolling) the (?:extra |critical )?(?:[a-z]+ )?damage"
	+ "(?: the target takes| (?:for|of) (?:a|the) critical hit)?)?";
const ADDED = "(?: and add (?:it|them|the result) (?:to|as) (?:the )?(?:extra |total )?damage(?: (?:of the critical hit|dealt|of the weapon's damage type))?)?";
const form = (...parts) => new RegExp(`^${parts.join("")}$`, "i");

/** [form of a sentence, match => {count, attack?, type?}]. `attack` has the words "melee", "ranged" and "weapon". */
const EXTRA_DICE = [
	[
		form(ROLL, DICE, " when determining the extra damage for a critical hit ", WITH),
		([, count, attack]) => ({count, attack}),
	],
	[
		form(WHEN_CRITICAL, " ", WITH, ", ", ROLL, "one of (?:the|its) (?:weapon's )?damage dic?e (", COUNT, "|an) (?:additional|extra|more) times?", ADDED),
		([, attack, count]) => ({attack, count}),
	],
	[
		form(WHEN_CRITICAL, " ", WITH, ", ", ROLL, DICE, OF_THE_HIT, ADDED),
		([, attack, count]) => ({attack, count}),
	],
	[
		form(WHEN_CRITICAL, " that deals ([a-z]+) damage(?: to a creature)?, ", ROLL, DICE, OF_THE_HIT, ADDED),
		([, type, count]) => ({type: lc(type), count}),
	],
];

const toRule = sentence => sentence.replace(/\.$/, "").replace(AT_LEVEL, "").replace(JOINED, "").replace(IN_USE, "");

/** The additional dice of a critical hit that a sentence gives: {count, attack, type}, or null. */
export function criticalDiceOf (sentence) {
	const line = toRule(sentence);
	for (const [expr, read] of EXTRA_DICE) {
		const match = expr.exec(line);
		if (!match) continue;
		const {count, attack = "", type = null} = read(match);
		return {count: numberOf(lc(count)) || 1, attack: lc(attack), type};
	}
	return null;
}

const readExtras = sentenceReader(criticalDiceOf, withoutChoices);

/** "Brutal Critical (2 dice)" is a later form of "Brutal Critical (1 die)", so only the higher number counts. */
const plainName = name => String(name).replace(/ \([^)]*\)$/, "");

/** The features with additional dice for a critical hit: [{name, count, attack, type}]. `named` are the features of the character. */
export function criticalExtras (named) {
	const byName = new Map();
	for (const {name, entries} of named) {
		const [found] = readExtras(entries);
		const key = plainName(name);
		if (found && !(byName.get(key)?.count >= found.count)) byName.set(key, {name: key, ...found});
	}
	return [...byName.values()];
}

/** Whether an additional die counts for an attack of the sheet. An unarmed strike is a melee attack, and it is no weapon. */
function countsFor ({attack, type}, row) {
	if (type && damageTypeName(row.damageType) !== type) return false;
	if (/\bmelee\b/.test(attack) && !row.reach) return false;
	if (/\branged\b/.test(attack) && !row.range) return false;
	if (row.unarmed || row.asStrike) return Boolean(type) || /\bunarmed\b/.test(attack);
	return Boolean(type) || !row.isSpell;
}

/** The additional dice for a critical hit with this attack: [{name, count}]. */
export function criticalExtrasOf (extras, row) {
	return /\dd\d/.test(row.damage || "") ? extras.filter(extra => countsFor(extra, row)).map(({name, count}) => ({name, count})) : [];
}

/** The dice for `expression`, such as "+1d12" for "1d12+4" with one additional die. An empty text without one. */
export function extraDice (extras = [], expression = "") {
	const [, faces] = /\d*d(\d+)/.exec(expression) || [];
	const count = extras.reduce((all, one) => all + one.count, 0);
	return faces && count ? `+${count}d${faces}` : "";
}

const DEATH_SAVE = /^when(?:ever)? you roll (?:an? )?(\d+)(?: ?(?:[-–—]|to|or) ?(?:20|higher))? on (?:the d20 for )?a death saving throw, you gain the (?:benefits?|effects?) of (?:rolling|having rolled) a (?:natural )?20(?: on it)?$/i;

/**
 * "When you roll a death saving throw, you can treat a roll of 19 as if you rolled a 20", "a 19 or better counts as if you
 * had rolled a natural 20"
 */
const LIKE_A_20 = /^when(?:ever)? you (?:roll|make) (?:a )?death saving throws?,? (?:you (?:can )?treat )?an? (?:roll of )?(\d+)(?: or (?:better|higher))? (?:counts )?as (?:if you (?:had )?rolled )?an? (?:natural )?20(?: on the (?:die|d20))?$/i;

const readDeathSaves = sentenceReader(sentence => {
	const rule = toRule(sentence);
	return Number((DEATH_SAVE.exec(rule) || LIKE_A_20.exec(rule))?.[1]) || null;
});

/** What helps like a 20 on a death save: {from, name}. `from` is the lowest number on the d20, and `name` the feature. */
export function deathSaveCritical (named) {
	const found = named.map(({name, entries}) => ({name, from: Math.min(20, ...readDeathSaves(entries))}));
	return found.reduce((best, one) => (one.from < best.from && one.from >= 2 ? one : best), {name: null, from: 20});
}
