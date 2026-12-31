// What a text says about critical hits and death saves, as rules for `effectOf` in text-effects.js: "you can roll one
// additional weapon damage die when determining the extra damage for a critical hit with a melee attack", "when you roll
// 18-20 on a Death Saving Throw, you gain the benefit of rolling a 20 on it". A sentence with another form gives nothing,
// because it can have a condition that only the player knows.
import {sentenceReader, withoutChoices} from "./feature-text.js";
import {numberOf} from "./number-words.js";
import {criticalRangeOf} from "./text-critical-range.js";
import {lc} from "../util.js";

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

/** [form of a sentence, groups => {count, attack?, type?}]. `attack` has the words "melee", "ranged" and "weapon". */
const EXTRA_DICE = [
	[
		form(ROLL, DICE, " when determining the extra damage for a critical hit ", WITH),
		([count, attack]) => ({count, attack}),
	],
	[
		form(WHEN_CRITICAL, " ", WITH, ", ", ROLL, "one of (?:the|its) (?:weapon's )?damage dic?e (", COUNT, "|an) (?:additional|extra|more) times?", ADDED),
		([attack, count]) => ({attack, count}),
	],
	[
		form(WHEN_CRITICAL, " ", WITH, ", ", ROLL, DICE, OF_THE_HIT, ADDED),
		([attack, count]) => ({attack, count}),
	],
	[
		form(WHEN_CRITICAL, " that deals ([a-z]+) damage(?: to a creature)?, ", ROLL, DICE, OF_THE_HIT, ADDED),
		([type, count]) => ({type, count}),
	],
];

const DEATH_SAVE = /^when(?:ever)? you roll (?:an? )?(\d+)(?: ?(?:[-–—]|to|or) ?(?:20|higher))? on (?:the d20 for )?a death saving throw, you gain the (?:benefits?|effects?) of (?:rolling|having rolled) a (?:natural )?20(?: on it)?$/i;

/**
 * "When you roll a death saving throw, you can treat a roll of 19 as if you rolled a 20", "a 19 or better counts as if you
 * had rolled a natural 20"
 */
const LIKE_A_20 = /^when(?:ever)? you (?:roll|make) (?:a )?death saving throws?,? (?:you (?:can )?treat )?an? (?:roll of )?(\d+)(?: or (?:better|higher))? (?:counts )?as (?:if you (?:had )?rolled )?an? (?:natural )?20(?: on the (?:die|d20))?$/i;

const diceRule = ({count, attack = "", type = null}) => ({criticalDice: {count: numberOf(count) || 1, attack, type}});

/**
 * [form of a sentence, groups => rule]. The rules: `criticalDice` {count, attack, type}, and `deathSaveFrom`, the lowest
 * number that counts as a 20 on a death save.
 */
export const CRITICAL_FORMS = [
	...EXTRA_DICE.map(([expr, read]) => [expr, groups => diceRule(read(groups))]),
	...[DEATH_SAVE, LIKE_A_20].map(expr => [expr, ([from]) => ({deathSaveFrom: Number(from)})]),
];

const AT_LEVEL = /^(?:(?:starting|beginning) )?(?:at|from) \d+(?:st|nd|rd|th) level,? /i;
/** The level of the feature itself: "Beginning when you choose this archetype at 3rd level, " */
const OWN_LEVEL = /^(?:beginning|starting) when you choose this [a-z]+ at \d+(?:st|nd|rd|th) level, /i;
/** "While wearing this ring, " */
const IN_USE = /^(?:while|when) (?:(?:you are|you're) )?(?:wearing|holding|wielding|carrying|attuned to) (?:this|the|these) (?:(?! and )[a-z' -]){2,40}, /i;
const JOINED = /^(?:in addition|additionally|also|moreover|furthermore), /i;

/** The rule of one sentence of a feature, or null. */
export function criticalRuleOf (sentence) {
	const line = sentence.replace(/\.$/, "").replace(OWN_LEVEL, "").replace(AT_LEVEL, "").replace(JOINED, "").replace(IN_USE, "");
	const [expr, read] = CRITICAL_FORMS.find(([one]) => one.test(line)) || [];
	if (expr) return read(expr.exec(line).slice(1).map(group => group && lc(group)));
	return AT_LEVEL.test(sentence) ? null : criticalRangeOf(line); // fixed-values.js compares the level
}

/** The rules for critical hits and death saves in the entries of a feature. A choice of the player gives none. */
export const criticalRules = sentenceReader(criticalRuleOf, withoutChoices);
