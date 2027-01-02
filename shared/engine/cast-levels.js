// The level of a spell that a feature or an item casts higher than its own: "you can cast hellish rebuke as a 2nd-level spell",
// "you can cast thunderwave at 3rd level from the lance". The data marks most of them ("hellish rebuke#2"). This module
// knows the mark, and it reads the text where the mark is not there.
import {allTexts, sentences} from "./feature-text.js";
import {lc} from "../util.js";

/** The level in the mark of a spell, or null. Another mark is "#c" for a cantrip. */
export const markedLevel = ref => Number(/#([1-9])(?=$|\|)/.exec(ref)?.[1]) || null;

const WORDS = {__proto__: null, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9};
const LEVEL = `(?:level ([1-9])\\b|([1-9])(?:st|nd|rd|th)[ -]level|(${Object.keys(WORDS).join("|")})[ -]level)`;
const SPELL_TAG = /\{@spell ([^|}]{1,80})[^}]{0,200}\}/g;
/** What can stand between the name of the spell and the level: its save, where it comes from, on whom. */
const BETWEEN = "(?: spell)?(?: \\([^()]{1,80}\\))?(?: (?:from|with|on|using) [a-z' ]{1,30}?)?";
const AS_LEVEL = new RegExp(`«([^»]{1,80})»${BETWEEN} (?:as if with a|as|at)(?: an?| its)? ${LEVEL}`, "g");
/** "inflict wounds (level 3 version, 3 charges)" */
const VERSION = new RegExp(`«([^»]{1,80})» \\(${LEVEL} version\\b`, "g");
/** Such a sentence changes other casts, it has a price for the higher level, or it compares something with the spell. */
const OTHER_CASTS = /^(?:when|whenever|if) you (?:cast|use)\b|\bcharges? to cast\b|\bas if (?:it|the)\b/;

/** The spells of a text with the level at which they are cast: a Map from the name to the level. */
export function castLevels (entries) {
	const found = new Map();
	if (!JSON.stringify(entries ?? null).includes("{@spell ")) return found;
	for (const line of allTexts(entries).flatMap(text => sentences(text.replace(SPELL_TAG, "«$1»"))).map(lc)) {
		if (!/\bcast/.test(line)) continue;
		// "Expend 1 or more charges to cast one of the following spells: fire test (level 3 version, 3 charges)" has no price for a level.
		for (const [, name, ...levels] of [...(OTHER_CASTS.test(line) ? [] : line.matchAll(AS_LEVEL)), ...line.matchAll(VERSION)]) {
			const level = levels.find(Boolean);
			found.set(name, WORDS[level] || Number(level));
		}
	}
	return found;
}
