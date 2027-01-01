// What a feature says about the uses of other features of the character: more of them, or back sooner.
import {COUNT, countOf, numberIn} from "./amounts.js";
import {isAnotherNumber, isExtra, withoutLooks} from "./no-limit.js";
import {ALL_BACK, AT_LEVEL, AT_REST, PER_REST, complete, firstMatch} from "./phrases.js";
import {THING} from "./wording.js";

/** One group: the name of another feature. */
const OTHER = `(?!it\\b|(?:this|the) ${THING}\\b)(?:your )?([^,.]{2,60}?)(?: feature)?`;
/** A name in "you can use Loud Song twice per rest", where no "regain" shows that it is a name. */
const USED = "(?!(?:this|these|it|an?|bonus|action|reaction)\\b|magic action\\b)([^,.]{2,60}?)(?: feature| ability| trait)?";

/** A later feature that gives the uses of another one back sooner: match => {name, recharge}. */
const SOONER = complete([
	[
		`you (?:now )?regain all(?: of)?(?: your)? expended uses of ${OTHER} when you finish (?:a short or long rest|a short rest)`,
		([, name]) => ({name, recharge: "short"}),
	],
	[
		`you (?:also )?(?:now )?regain (?:your|the) use of ${OTHER} when(?:ever)? you finish a short or long rest`,
		([, name]) => ({name, recharge: "short"}),
	],
	[`you (?:now )?regain one expended use of ${OTHER} when you finish a short rest`, ([, name]) => ({name, recharge: "short1"})],
	[`when you finish a short rest, you regain one expended use of ${OTHER}`, ([, name]) => ({name, recharge: "short1"})],
]);

/** A later feature that gives more uses of another one: match => {name, count}. */
const MORE = complete([
	[`(?:${AT_LEVEL}, )?you can use (?:your |the )?${USED} ${COUNT} ${PER_REST}`, ([, , name, count]) => ({name, count: countOf(count)})],
]);

/** "You can invoke each rune you know from your Rune Carver feature twice, rather than once": all options with this last word. */
const EACH_KNOWN = new RegExp("^you can [a-z]+ each ([a-z]+) you know (?:from your [^,.]{2,60} feature )?(twice|(?:two|three) times)"
	+ `(?:,? rather than once)?[,.] ?(?:and you ${ALL_BACK} ${AT_REST}\\.)?$`);

/** What a sentence says about the uses of other features: {kind, value}, or null. */
export function aboutOthers (line) {
	const sooner = firstMatch(SOONER, line);
	if (sooner) return {kind: "sooner", value: sooner};
	const more = firstMatch(MORE, line);
	if (more) return {kind: "more", value: more};
	const [, word, times] = EACH_KNOWN.exec(line) || [];
	return word ? {kind: "each", value: {word, ...numberIn(times)}} : null;
}

const WITH_A_REST = /\b(?:uses?|again)\b.*\b(?:finish|between|before|after|per|each) (?:an? |your |the )?(?:short|long|rests?)\b/;
/** Whether a sentence changes the uses of another feature that it names: it has another number or a rest. */
export function changesOthers (line) {
	const text = withoutLooks(line);
	return !isExtra(line) && (isAnotherNumber(text) || WITH_A_REST.test(text));
}
