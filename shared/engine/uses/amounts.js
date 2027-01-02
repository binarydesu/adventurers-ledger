// The number of uses in a sentence: the expressions for it, and the functions that read what they find.
import {numberOf} from "../number-words.js";

const ABILITY = "strength|dexterity|constitution|intelligence|wisdom|charisma";
const MODIFIER = `(?:${ABILITY}) modifier(?:,? \\((?:a )?minimum of (?:once|one|1)\\))?`;
/** "proficiency bonus", "charisma modifier (minimum of one)" */
export const BONUS = `(?:proficiency bonus|${MODIFIER})`;

const SPELL_MODIFIER = "(?:[a-z'-]+ )?spellcasting (?:ability )?modifier";
const EITHER_MODIFIER = `(?:${ABILITY}) or (?:${ABILITY}) modifier`;
const STAGE = "(?:[a-z-]+ )?transformation stage";
const BASIS = `(?:proficiency bonus|${SPELL_MODIFIER}|${EITHER_MODIFIER}|[a-z]+ modifier|${STAGE}|(?:[a-z' -]{1,30} )?level)`;
const AMOUNT_TEXT = `(?:(?:one|\\d) (?:\\+|plus) )?(?:twice |half )?your ${BASIS}(?: (?:\\+|plus) your ${BASIS})?(?: \\(rounded up\\))?`
	+ "(?: \\(?(?:a )?minimum of (?:once|one|1)(?: die)?\\)?)?";
/** One group: "1 + your warlock level", "twice your proficiency bonus", "half your proficiency bonus (rounded up)". */
export const AMOUNT = `(${AMOUNT_TEXT})`;

const COUNT_TEXT = "twice|(?:two|three|four|five|six|\\d) times";
/** One group: "twice", "three times". */
export const COUNT = `(${COUNT_TEXT})`;
const SEVERAL_TEXT = `${COUNT_TEXT}|a (?:total )?number of times equal to ${AMOUNT_TEXT}`;
/** One group: each number of uses but "once". */
export const SEVERAL = `(${SEVERAL_TEXT})`;
/** One group: each number of uses. */
export const TIMES = `(once|${SEVERAL_TEXT})`;

/** The number of a text of COUNT. */
export const countOf = text => (text === "twice" ? 2 : numberOf(text.split(" ")[0]));

const AMOUNT_PARTS = /^(?:(one|\d) (?:\+|plus) )?(?:(twice|half) )?your ([a-z' +-]+?)( \(rounded up\))?( \(?(?:a )?minimum .*)?$/;
const FACTORS = {twice: 2, half: 0.5};
const ABILITY_MODIFIER = new RegExp(`^(${ABILITY}) modifier$`);
const LEVEL_OF = /^(?:([a-z' -]+) )?level$/;

const EITHER = new RegExp(`^(${ABILITY}) or (${ABILITY}) modifier$`);
/**
 * What the number depends on: "charisma modifier" as {ability: "cha"}, "warlock level" as {levelOf: "warlock"}, or null.
 * `ability` is "spell" for the ability of the spells, "raised" for the one that the feat increases, and a list for the better one of two abilities.
 */
function basisOf (text) {
	if (text === "proficiency bonus") return {pb: true};
	const [, ability] = ABILITY_MODIFIER.exec(text) || [];
	if (ability) return {ability: ability.slice(0, 3)};
	if (/\bspellcasting (?:ability )?modifier$/.test(text)) return {ability: "spell"};
	if (text === "raised modifier") return {ability: "raised"};
	const either = EITHER.exec(text);
	if (either) return {ability: either.slice(1).map(name => name.slice(0, 3))};
	if (/\btransformation stage$/.test(text)) return {isStage: true};
	const level = LEVEL_OF.exec(text);
	return level && {levelOf: level[1] || "character"};
}

/**
 * "1 + your warlock level" as {levelOf: "warlock", plus: 1}, or null. Without `plus`, `factor` and `min`, the number is the
 * value itself. `also` is a second value that counts too. A half is rounded down, as the rules say, and with `roundUp` up.
 */
export function amountOf (text) {
	const [, one, times, of, isRoundedUp, minimum] = AMOUNT_PARTS.exec(text) || [];
	const [first, second] = of ? of.split(/ (?:\+|plus) your /) : [];
	const basis = first ? basisOf(first) : null;
	const also = second ? basisOf(second) : null;
	if (!basis || (second && !also)) return null;
	return {
		...basis,
		...(also ? {also} : {}),
		...(one ? {plus: numberOf(one)} : {}),
		...(times ? {factor: FACTORS[times]} : {}),
		...(isRoundedUp ? {roundUp: true} : {}),
		...(basis.ability || minimum ? {min: minimum ? 1 : 0} : {}),
	};
}

/** A text of TIMES as {count}, {pb} or {ability, min}, or null. A pool has its number as an object already. */
export function numberIn (times) {
	if (typeof times === "object") return times;
	const [, amount] = /^(?:a )?(?:total )?number of times equal to (.+)$/.exec(times) || [];
	if (amount) return amountOf(amount);
	return {count: times === "once" ? 1 : countOf(times)};
}
