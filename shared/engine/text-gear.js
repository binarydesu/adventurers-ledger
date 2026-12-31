// What a text says about gear, as rules in the form of FLAT_EFFECTS: "While you wear medium armor, it doesn't impose
// disadvantage on your Stealth checks", "you can attune to up to four magic items at once". The data has no fields for it.
import {sentenceReader} from "./feature-text.js";
import {lc} from "../util.js";

const TAKES_AWAY = /\b(?:(?:doesn't|does not|don't|do not|never|no longer) (?:impose|have|suffer|gain|cause)|ignores?)\b/i;
const NO_DISADVANTAGE = [TAKES_AWAY, /\bdisadvantage\b/i];
const HEAVY_WEAPONS = [/\bheavy\b/i, /\bweapons?\b/i];
/** Forms in this order. One pattern for all of them would be slow with a long text. */
const QUIET_ARMOR = [...NO_DISADVANTAGE, /\bstealth\b/i];
const LIGHTER_WEAPONS = [[...NO_DISADVANTAGE, ...HEAVY_WEAPONS], [...HEAVY_WEAPONS, ...NO_DISADVANTAGE]];

/** Whether a part of the line without a period has all the forms, one behind the other. */
const hasInOrder = (line, forms) => line.split(".").some(part => {
	let from = 0;
	return forms.every(form => {
		const found = form.exec(part.slice(from));
		if (found) from += found.index + found[0].length;
		return found;
	});
});

const ALL_KINDS = ["light", "medium", "heavy"];

/** The kinds of armor that a sentence names. A sentence without a kind means all armor. */
function kindsIn (line) {
	const kinds = line.match(/\b(?:light|medium|heavy)\b/gi)?.map(lc);
	return kinds || ALL_KINDS;
}

const ATTUNE_TEXT = /\battune to up to (four|five|six|[4-6]) magic items\b/i;
const ATTUNE_NUMBERS = new Map([["four", 4], ["five", 5], ["six", 6], ["4", 4], ["5", 5], ["6", 6]]);

/**
 * The rule of one sentence, or null. `quietArmor` are the kinds of armor without a disadvantage on Stealth, `heavyWeapons`
 * says that heavy weapons give none, and `attuneTo` is the number of magic items.
 */
function gearRuleOf (line) {
	const [, number] = ATTUNE_TEXT.exec(line) || [];
	const rule = {
		...(number && {attuneTo: ATTUNE_NUMBERS.get(lc(number))}),
		...(hasInOrder(line, QUIET_ARMOR) && {quietArmor: kindsIn(line)}),
		...(LIGHTER_WEAPONS.some(forms => hasInOrder(line, forms)) && {heavyWeapons: true}),
	};
	return Object.keys(rule).length ? rule : null;
}

/** The rules about gear in the entries of a feature or an item, as a list. */
export const gearRules = sentenceReader(gearRuleOf);
