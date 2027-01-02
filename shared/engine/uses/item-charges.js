// The charges of an item in two sentences: "The shield has 4 charges. … The shield regains 1d4 expended charges daily at dawn." A
// feature makes such an item, for example an infusion, and then the feature has the counter. Some items have them only in the text.
import {allTexts, sentences} from "../feature-text.js";

const HAS = /^(?:this|the) (?<item>[a-z]{3,12}) has (?<count>\d{1,2}) charges(?:[.]$| and can\b|, which are\b)/i;
const REGAINS = new RegExp("^(?:it|(?:this|the) (?<item>[a-z]{3,12})) regains (?<amount>\\d+d\\d+(?: ?\\+ ?\\d+)?|all)(?: of)?(?: its)?"
	+ "(?: expended)? charges (?:daily )?at (?:dawn|dusk)[.]$", "i");

/** {count, recharge, amount?} of the item, or null. Both sentences must be about the same one. */
export function itemCharges (entries) {
	const lines = allTexts(entries).flatMap(sentences);
	const find = form => lines.map(line => form.exec(line)?.groups).find(Boolean);
	const [has, regains] = [find(HAS), find(REGAINS)];
	if (!regains || !Number(has?.count) || (regains.item && regains.item.toLowerCase() !== has.item.toLowerCase())) return null;
	return {count: Number(has.count), recharge: "day", ...(regains.amount === "all" ? {} : {amount: regains.amount.replace(/ /g, "")})};
}
