// Two values of an item that its text says clearly, while the field of the data has an older or a general one: the type of the damage of a weapon
// ("which deals force damage instead of piercing damage") and the charges that come back ("has 10 charges and regains 1d6 + 4 expended charges").
import {sentenceReader} from "./feature-text.js";
import {lc, stripTags} from "../util.js";

const CODES = {
	__proto__: null, acid: "A", cold: "C", fire: "F", force: "O", lightning: "L", necrotic: "N", poison: "I", psychic: "Y", radiant: "R", thunder: "T",
	bludgeoning: "B", piercing: "P", slashing: "S",
};
const OTHER_TYPE = new RegExp(`^(.*)\\bdeals? (${Object.keys(CODES).join("|")}) damage,? `
	+ "(?:instead of|rather than) (?:bludgeoning|piercing|slashing|its normal damage)\\b", "i");
/** Words before the type that say that it counts only for a time or after a choice. */
const ONLY_THEN = /\b(?:while|when|whenever|if|can|as an?|once|until|choose|on a hit)\b/i;
const typesIn = sentenceReader(line => {
	const [, before, type] = OTHER_TYPE.exec(stripTags(line)) || [];
	return type && !ONLY_THEN.test(before) ? CODES[lc(type)] : null;
});
/** The code of the damage type that the text gives a weapon for good, or null. */
export const damageTypeInText = ({entries}) => typesIn(entries)[0] || null;

const GAINS_BACK = /\bhas (\d{1,3}) charges\b[^.]{0,60}?\bregains? (\d{0,2}d\d{1,2}(?: ?\+ ?\d{1,2})?|\d{1,2}) (?:of its )?(?:expended )?charges\b/i;
const gainsIn = sentenceReader(line => {
	const [, max, amount] = GAINS_BACK.exec(stripTags(line)) || [];
	return amount ? {max: Number(max), amount: amount.replace(/\s+/g, "")} : null;
});
/** What an item with `charges` charges gets back according to its text, or null. An item with several states has one number for each. */
export function gainInText ({charges, entries}) {
	const found = [...new Set(gainsIn(entries).filter(({max}) => max === charges).map(({amount}) => amount))];
	return found.length === 1 ? found[0] : null;
}
