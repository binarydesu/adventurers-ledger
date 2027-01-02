// What an item holds when the character finds it: "The kit has ten uses", "This jar contains 1d4 + 1 doses". The player counts it
// down. A number of dice gives the highest number, and the player marks at once what the own one does not have.
import {allTexts, sentences} from "./feature-text.js";
import {numberOf} from "./number-words.js";
import {lc} from "../util.js";

const DICE = /^(\d+)d(\d+)(?: ?\+ ?(\d+))?$/;
/** The highest result of "1d4 + 1", a number as a word or in digits, or 0. */
export function highestOf (text) {
	const [, count, faces, more] = DICE.exec(String(text).trim()) || [];
	return count ? Number(count) * Number(faces) + Number(more || 0) : numberOf(text) || 0;
}

const NUMBER = "(?<count>\\d+d\\d+(?: ?\\+ ?\\d+)?|\\d+|[a-z]{3,9})";
const UNIT = "(?<unit>uses|doses|servings|pinches|charges|beads|film cards|cakes|pages|sheets)";
/** A plant that the player eats or spends leaf by leaf. */
const LEAVES = "(?:matured )?(?<unit>leaves)[.]$";
const WHO = "(?:this|the|a|an|each|it)\\b(?! full)[^.;:]{0,60}?";
const FORMS = [
	`^(?:when found, )?${WHO} (?:has|contains?(?: a maximum of)?|is (?:filled|typically found) with) (?:about )?`
		+ `${NUMBER} (?:magic |magical |blank |remaining )?${UNIT}\\b(?! each\\b)(?!,? (?:and|which|but) [^.]*\\bregain)`,
	`\\b(?:vial|bottle|jar|box|pouch) containing ${NUMBER} ${UNIT}[.]$`,
	`^${WHO} (?:fully )?(?:dissolves|crumbles|is (?:destroyed|used up)) after ${NUMBER} ${UNIT}[.]$`,
	`^(?:this|the|a|an) [^.;:]{3,40} begins existence with ${NUMBER} ${UNIT} and cannot regain charges\\b`,
	`^(?:however, )?(?:a|an|this|the|[a-z]+) [^.;:]{3,160} (?:and has|in the wild with) ${NUMBER} ${LEAVES}`,
].map(form => new RegExp(form));
/** "The book regains all its charges at dawn": another reader knows such a number, or nobody does. */
const COMES_BACK = /(?<!\bcannot )(?<!\bcan't )\bregains?\b[^.]{0,60}\b(?:charges?|uses?|doses)\b/;

const cache = new WeakMap();
/** {count, unit?} of an item that is used up, or null. `unit` is what the number counts when it is no use. */
export function stockOf (entries) {
	if (!Array.isArray(entries)) return null;
	if (cache.has(entries)) return cache.get(entries);
	const lines = allTexts(entries).flatMap(sentences).map(lc);
	const found = lines.some(line => COMES_BACK.test(line)) ? [] : lines.map(line => FORMS.map(form => form.exec(line)?.groups).find(Boolean));
	const {count, unit} = found.find(Boolean) || {};
	const max = highestOf(count || "");
	const stock = max > 1 ? {count: max, ...(unit === "uses" ? {} : {unit})} : null;
	cache.set(entries, stock);
	return stock;
}
