// Features with a pool of dice or points, and features that make a number of things. Both need their number and their rest.
import {numberOf} from "../number-words.js";
import {AMOUNT, BONUS, amountOf} from "./amounts.js";
import {AT_LEVEL, REST, complete} from "./phrases.js";

// ---------- Pools ----------

const DICE = "(?:d\\d+s?|dice)";
const NUMBER_WORD = "one|two|three|four|five|six|seven|eight|nine|ten|\\d+";
const OF_POOL = "(?: that you (?:can )?(?:spend|expend|use) to [^.]{1,80}| to fuel [^.]{1,80}|, (?:and they|which) [^.]{1,120})?";
const SPENT_DICE = "(?:of )?(?:your |the )?(?:expended|spent) (?:([a-z' ]{3,30}) )?dice";
/** One group: the name of the points or the dice of a feature. Hit Dice and spell slots belong to something else. */
const NAME = "((?![a-z' ]*\\bhit\\b|temporary\\b|additional\\b|extra\\b|more\\b)[a-z' ]{3,25} (?:dice|points|charges))";
const OF_NAMED = "(?:, (?:each of )?which (?:are|is) (?:an? )?d\\d+s?(?: for you)?|, which (?:you can|fuel|represent) [^.]{1,120}"
	+ "| to (?:spend|use|fuel) [^.]{1,80})?";

const numberText = text => (numberOf(text) ? {times: {count: numberOf(text)}} : null);
const amountText = text => {
	const times = amountOf(text);
	return times && {times};
};
const STEP = /(\d+) \((\d+) dice\)/g;

/** [sentence, match => {times, rest, label, steps, oneMoreAt}]. `label` is the name of the dice. */
export const POOL_RULES = complete([
	[`you have a pool of ([a-z]+|\\d+) ${DICE}${OF_POOL}`, ([, count]) => numberText(count)],
	[`you have a pool of ${DICE}${OF_POOL}`, () => ({})],
	[
		`(?:the number of dice in (?:the|this|your) pool|this pool has a number of ${DICE}) (?:equals|equal to|is equal to) ${AMOUNT}`,
		([, amount]) => amountText(amount),
	],
	[
		`you have (?:a pool of [a-z ]{3,40} represented by )?a number of (?:these )?${DICE} equal to ${AMOUNT}${OF_POOL}`,
		([, amount]) => amountText(amount),
	],
	[
		"the pool's maximum number of dice increases by one when you reach [a-z' -]{3,30} levels ((?:\\d+ \\(\\d+ dice\\)(?:, and |, | and )?){1,6})",
		([, steps]) => ({steps: [...steps.matchAll(STEP)].map(([, level, count]) => [Number(level), Number(count)])}),
	],
	[
		`(?:your pool|the pool|you) regains? all ${SPENT_DICE} when you finish ${REST}`,
		([, name, rest]) => ({rest, label: name && `${name} dice`}),
	],
	// "You have four luck points.", "You have a number of luck dice equal to your proficiency bonus, which are d6s."
	[`you (?:have|gain) (${NUMBER_WORD}) ${NAME}${OF_NAMED}`, ([, count, label]) => ({...numberText(count), label})],
	[`you have a number of ${NAME} equal to ${AMOUNT}${OF_NAMED}`, ([, label, amount]) => ({...amountText(amount), label})],
	[
		`(?:[^.;]{1,200},? and )?you regain (?:all|any) (?:of )?(?:your |the )?(?:expended |spent )?(?:${NAME}|points|charges) when you finish ${REST}`,
		([, label, rest]) => ({rest, label}),
	],
	// "You gain another luck die at 7th level and one more at 15th level."
	[
		`you gain (?:another|one additional|an additional) [a-z' ]{3,25} (?:die|point) ${AT_LEVEL}(?:,? and (?:another|one more)(?: one)? ${AT_LEVEL})?`,
		([, level, next]) => ({oneMoreAt: [level, next].filter(Boolean).map(Number)}),
	],
	[
		"(?:in addition, )?as a bonus action, you can regain one expended [a-z' ]{3,30} die, but you can't do so again until you finish [a-z ]{5,30}",
		() => ({}),
	],
]);

/** A pool that grows in words that no rule reads: its number is not known. */
const GROWS = new RegExp([
	"\\b(?:another|additional|more|extra)\\b[^.]{0,40}\\b(?:die|dice|points?|charges?)\\b[^.]*\\b(?:levels?|time)\\b",
	"\\blevel \\(\\d+(?:d\\d+| dice)\\)",
	"\\b(?:pool|number of dice)\\b[^.]{0,80}\\b(?:increases?|grows?)\\b",
	"\\bto add a die\\b",
].join("|"));
export const poolGrows = line => GROWS.test(line);

// ---------- Things that the feature makes ----------

const WITH_TOOLS = "(?:(?:use|with) [^,.:;]{3,60} to |spend (?:one|1) hour to )?";
const MAKES = `you (?:can|may) ${WITH_TOOLS}(?:cook|create|craft|make|brew|produce|prepare|bake) (?:up to )?a number of `
	+ `(?!spells\\b|attacks\\b|additional\\b)(?:[a-z'-]+ ){1,6}equal to (your ${BONUS})`
	+ "(?:,? (?:if|provided|using|each|which|and they) [^.]{1,160})?";

/**
 * "Whenever you finish a long rest, you can cook a number of treats equal to your proficiency bonus." The things that a
 * feature makes are a stock with a number, when the feature has no other limit.
 */
export const STOCK = complete([
	[
		`(?:with (?:one|1) hour of work or )?(?:when(?:ever)?|each time) you finish ${REST}, ${MAKES}`,
		([, rest, amount]) => ({...amountText(amount), rest}),
	],
	[`at the end of (?:each|every|a) (long rest|short or long rest), ${MAKES}`, ([, rest, amount]) => ({...amountText(amount), rest})],
	// Without a rest, the player counts them back after the work.
	[`with (?:one|1) hour of work[^,.;:]{0,120}, ${MAKES}`, ([, amount]) => ({...amountText(amount), rest: "work"})],
]);
