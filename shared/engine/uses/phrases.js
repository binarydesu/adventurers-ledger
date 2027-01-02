// The parts of a sentence that several rules for the uses of a feature share: a rest, the feature itself, and the end of
// the limit. All are texts for an expression, in the usual words of wording.js. A group is there only for a rest.
import {THING} from "./wording.js";

/** One group: the rest that gives the uses back. */
export const REST = "(a short or long rest|a long or short rest|a short rest or a long rest|a long rest or short rest|a long rest|a short rest|a rest)";
/** One group: "once per long rest", "twice per day". */
export const PER_REST = "(?:per|each|every|before a|before finishing a) (short or long rest|long or short rest|short rest|long rest|day)";
export const AT_REST = `(?:when you finish|upon finishing|after finishing|after) ${REST}`;
/** One group: the level. */
export const AT_LEVEL = "at (\\d+)(?:st|nd|rd|th) level";

/** The feature itself. */
export const THIS = `(?:this ${THING}|the feature|the chosen benefit|these benefits)`;
/** The spell that the text has named before. */
export const ONE_SPELL = "(?:it|the spell|that spell|this spell|your [a-z]+ spell)";
export const THIS_WAY = "(?:in )?(?:this|that) way";

export const USE_IT = `(?:use|take|do|gain) (?:it|so|${THIS})`;
export const USE_AGAIN = `(?:you can ${USE_IT}|using (?:it|${THIS})) again`;
/** Some limits also end at the start of a fight, which the player marks by hand. */
const OR_FIGHT = "(?:roll initiative(?: at the start of combat)? or (?:until you )?)?";
/** Two groups, and one of them has the rest: "you can't use it again until you finish a long rest". */
export const AGAIN = `(?:you can't ${USE_IT} again until you ${OR_FIGHT}(?:finish|take|start) ${REST}|`
	+ `(?:you )?must (?:finish|take) ${REST} (?:before ${USE_AGAIN}|to use (?:it|${THIS}) again))`;
/** One use, and the text then lets the player pay for more: "unless you expend a spell slot to use it again". */
export const PAY = `(?:${[
	",? unless (?:you|the feature) [^.]{1,160}",
	",? or (?:until )?(?:you|expend|spend|destroy|critically) [^.]{1,160}",
	", at which point [^.]{1,80}",
	",? though you can still cast it [^.]{1,80}",
	", and you know the [^,.]{3,40} until you start [a-z ]{5,20}rest",
].join("|")})?`;

export const ALL_EXPENDED = `(?:(?:(?:all|any)(?: of)? )?(?:your )?expended uses|all uses)(?: of (?:it|${THIS}))?`;
export const ALL_BACK = `(?:regain|recover) ${ALL_EXPENDED}`;

/** What the player does. A word for one of several things, or a number, says that the limit is not for the whole feature. */
export const DO = "(?:(?!\\b(?:either|one of|each|times|once|twice|level|cast an?|cast one|cast any)\\b)[^,.:;]){1,80}?";
/** A longer text before the limit, without the words that say for which of several things or for whom it counts. */
export const ANYTHING = "(?:(?!\\b(?:either|one of|each|any of|times|once|twice|or higher|same|such a|that (?:creature|target)|"
	+ "(?:creature|target) can't|companion|it can)\\b)[^.;:])";
/** The words before the number of uses. */
export const CAN = `(?:${ANYTHING}{1,250}(?:,|;| and) )?(?:you )?can ${DO}`;

/** Rules from [the complete sentence without its period, match => what it says]. */
export const complete = rules => rules.map(([text, read]) => [new RegExp(`^${text}\\.$`), read]);

/** What the first rule for this sentence reads, or null. */
export function firstMatch (rules, line) {
	for (const [expr, read] of rules) {
		const match = expr.exec(line);
		if (match) return read(match);
	}
	return null;
}

/** When the uses come back, as in the counters. `rest` is a text of REST, "day", "one" for one use on a short rest, or "work". */
export function rechargeOf (rest) {
	if (rest === "day") return "day";
	if (rest === "one") return "short1";
	if (rest === "work") return "none";
	return /short|^a rest$/.test(rest) ? "short" : "long";
}
