// The number of uses in a sentence: the expressions for it, and the functions that read what they find.
import {numberOf} from "../number-words.js";

const ABILITY = "strength|dexterity|constitution|intelligence|wisdom|charisma";
const MODIFIER = `(?:${ABILITY}) modifier(?:,? \\((?:a )?minimum of (?:once|one|1)\\))?`;
/** "proficiency bonus", "charisma modifier (minimum of one)" */
export const BONUS = `(?:proficiency bonus|${MODIFIER})`;

const AMOUNT_TEXT = "(?:(?:one|1) (?:\\+|plus) |twice )?your (?:proficiency bonus|[a-z]+ modifier|(?:[a-z' -]{1,30} )?level)"
	+ "(?: \\(?(?:a )?minimum of (?:once|one|1)(?: die)?\\)?)?";
/** One group: "1 + your warlock level", "twice your proficiency bonus". */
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

const AMOUNT_PARTS = /^(?:(one|1|twice) (?:\+ |plus )?)?your ([a-z' -]+?)( \(?(?:a )?minimum .*)?$/;
const ABILITY_MODIFIER = new RegExp(`^(${ABILITY}) modifier$`);
const LEVEL_OF = /^(?:([a-z' -]+) )?level$/;

/** What the number depends on: "charisma modifier" as {ability: "cha"}, "warlock level" as {levelOf: "warlock"}, or null. */
function basisOf (text) {
	if (text === "proficiency bonus") return {pb: true};
	const [, ability] = ABILITY_MODIFIER.exec(text) || [];
	if (ability) return {ability: ability.slice(0, 3)};
	const level = LEVEL_OF.exec(text);
	return level && {levelOf: level[1] || "character"};
}

/**
 * "1 + your warlock level" as {levelOf: "warlock", plus: 1}, or null. Without `plus`, `factor` and `min`, the number is the
 * value itself.
 */
export function amountOf (text) {
	const [, before = "", of, minimum] = AMOUNT_PARTS.exec(text) || [];
	const basis = of ? basisOf(of) : null;
	if (!basis) return null;
	return {
		...basis,
		...(before === "one" || before === "1" ? {plus: 1} : {}),
		...(before === "twice" ? {factor: 2} : {}),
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
