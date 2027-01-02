// One or two more uses of another feature: "You gain an additional use of your Second Wind and Action Surge class features", "You can use your
// Shifting trait one additional time". A feature or a worn item says it. uses/other-features.js reads a new number of uses.
import {plain} from "./moment-values.js";
import {sentenceReader} from "./feature-text.js";
import {lc} from "../util.js";

const COUNTS = {__proto__: null, a: 1, an: 1, one: 1, two: 2, three: 3};
const COUNT = "(?<count>an?|one|two|three)";
const NAMES = "(?<names>[^,.()]{3,60}?)(?: (?:class |species )?(?:features?|traits?|abilit(?:y|ies)))?";
/** Behind these words, the sentence has another part: "but can use Action Surge only once on a turn". */
const END = "(?: between rests)?(?:,? (?:but|and (?:you|can|regain))\\b.*)?$";
const FORMS = [
	"^(?:while [^,]{3,60}, |at \\d+(?:st|nd|rd|th) level, )?(?:in addition, )?"
		+ `you (?:also )?gain ${COUNT} (?:additional|extra) uses? of (?:your |the )?${NAMES}${END}`,
	`^(?:while [^,]{3,60}, )?(?:in addition, )?you can (?:also )?use (?:each of )?your ${NAMES} ${COUNT} (?:additional|extra|more) times?${END}`,
	// "You gain one use of the Channel Divinity feature from the Cleric class": for a character that has the feature already
	`^you gain ${COUNT} use of the (?<names>[a-z' ]{3,40}) feature from the [a-z]+ class\\b.*$`,
	// "You gain a craft slot and a craft of your choice from the list."
	`^you gain ${COUNT} (?<names>(?!spell\\b)[a-z]{3,20} slot)s?\\b.*$`,
].map(form => new RegExp(form, "i"));
/** "This feature" and "it" are the feature itself, and uses/rules.js reads its own number. */
const ITSELF = /^(?:this|the|it)\b/;

/** The sentence behind the new use: "You regain 1 expended use when you finish a Short Rest, and all expended uses when you finish a Long Rest." */
const ONE_BACK = /^you regain (?:1|one) expended use when you finish a short rest, and all\b/i;

/** Whether a sentence only adds uses to another feature, in lower case or not. */
export const addsUses = line => FORMS.some(form => form.test(plain(line).replace(/\.$/, "")));

const readLine = sentenceReader(line => {
	const text = plain(line).replace(/\.$/, "");
	if (ONE_BACK.test(text)) return {isBackSooner: true};
	const {names, count} = FORMS.map(form => form.exec(text)?.groups).find(Boolean) || {};
	return names && !ITSELF.test(lc(names)) ? {names: lc(names).split(/,? and (?:your )?|, (?:your )?/), count: COUNTS[lc(count)]} : null;
});
/** [{name, count, isBackSooner}] of one text */
function moreUsesIn (entries) {
	const found = readLine(entries);
	const isBackSooner = found.some(one => one.isBackSooner);
	return found.filter(({names}) => names).flatMap(({names, count}) => names.map(name => ({name, count, isBackSooner})));
}

/** The counters with the uses that the texts add. `texts` are {entries}: the features of the character and the worn items. */
export function withMoreUses (counters, texts) {
	const more = texts.flatMap(({entries}) => moreUsesIn(entries));
	if (!more.length) return counters;
	return counters.map(counter => {
		const own = more.filter(({name}) => [name, `${name}s`].includes(lc(counter.name)));
		if (!own.length || counter.unlimited || ["item", "custom"].includes(counter.origin?.type)) return counter;
		const isSooner = counter.recharge === "long" && own.some(one => one.isBackSooner);
		return {...counter, max: own.reduce((sum, {count}) => sum + count, counter.max), ...(isSooner ? {recharge: "short1"} : {})};
	});
}
