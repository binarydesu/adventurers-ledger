// How long something lasts, in turns of the character: "end" (this turn), "next-start" or "next-end" (the next turn), or a
// number of rounds. A longer time than MAX_ROUNDS gives null: nobody counts it at the table, and a rest or the player ends
// it. The texts of the data are untrusted.
import {plainTexts, sentences} from "./feature-text.js";
import {lc} from "../util.js";

/** One minute. */
export const MAX_ROUNDS = 10;
const ROUNDS_OF = {round: 1, minute: 10};
const WORDS = new Map([["a", 1], ["an", 1], ["one", 1], ["two", 2], ["three", 3], ["the next", 1], ["ten", 10]]);

const inRounds = (count, unit) => {
	const rounds = count * ROUNDS_OF[unit];
	return Number.isInteger(rounds) && rounds > 0 && rounds <= MAX_ROUNDS ? rounds : null;
};

const UNTIL_NEXT = /\b(?:until|before|through) the (start|end) of your next turn\b/;
const UNTIL_START = /\buntil (?:your next turn|your turn starts)\b/;
const FOR_ROUNDS = new RegExp(`\\b(?:for|lasts?)(?: for)? (?:up to |a duration of )?(\\d{1,2}|${[...WORDS.keys()].join("|")}) (round|minute)s?\\b`
	// "3 rounds for each level of the slot": the sheet does not know the slot.
	+ "(?! (?:for each|per)\\b)");

/** The duration that a sentence names, or null. */
export function durationIn (sentence) {
	const line = lc(sentence);
	const [, edge] = UNTIL_NEXT.exec(line) || [];
	if (edge) return `next-${edge}`;
	if (UNTIL_START.test(line)) return "next-start";
	const [, count, unit] = FOR_ROUNDS.exec(line) || [];
	return count ? inRounds(WORDS.get(count) ?? Number(count), unit) : null;
}

/** A time of any length, also one that nobody counts in rounds. */
const ANY_TIME = /\b(?:for|lasts?)(?: for)? (?:up to |the next |a duration of )?(?:\d{1,3}|[a-z]+) (?:round|minute|hour|day)s?\b|\bof your next turn\b/i;
/** Such a time is about what happens to others, or about the uses. */
const NOT_THIS = /\b(?:saving throw|again)\b|\bconditions? (?:for|until)\b|\b(?:frightened|charmed|blinded|stunned|poisoned|paralyzed)\b[^.]*\bfor\b/i;
const OF_OTHERS = /\b(?:target|creature)\b/i;

/**
 * How long the effect of a feature lasts, by the first sentence that names a time. A sentence about a creature counts only
 * when no other one names a time: "The target is cursed for 1 minute."
 */
export function featureDuration (entries) {
	const timed = plainTexts(entries).flatMap(sentences).filter(line => ANY_TIME.test(line) && !NOT_THIS.test(line));
	const first = timed.find(line => !OF_OTHERS.test(line)) ?? timed[0];
	return first ? durationIn(first) : null;
}

const LONGER = /\bextend(?:s|ed)? [^.]{0,40}\b(?:another|duration|(?:1|one|an additional) (?:more )?(?:round|minute))\b/i;
/** Whether the player can make it last longer, such as a rage of the 2024 rules. The sheet cannot know when it is over. */
export const canGoOn = entries => plainTexts(entries).some(text => LONGER.test(text));

/** The duration of a spell on somebody. One round ends at the edge of the turn that the text names. */
export function spellDuration (spell) {
	const list = Array.isArray(spell?.duration) ? spell.duration : [];
	const {amount, type} = list.length === 1 && list[0]?.type === "timed" ? list[0].duration || {} : {};
	const rounds = Object.hasOwn(ROUNDS_OF, String(type)) ? inRounds(Number(amount), type) : null;
	if (rounds !== 1) return rounds;
	return plainTexts(spell.entries).some(text => UNTIL_NEXT.exec(lc(text))?.[1] === "end") ? "next-end" : "next-start";
}
