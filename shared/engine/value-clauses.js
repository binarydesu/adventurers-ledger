// The parts of a sentence with several values: "You gain resistance to cold damage, a flying speed of 30 feet, and you can
// breathe water". Each part becomes a sentence of its own with "you" or "your" at its start.
import {lc} from "../util.js";

/** Such words can limit all parts, so a sentence with one of them has no parts. */
const BINDS_ALL = new RegExp("\\b(?:while|until|unless|during|only|except|but|(?<!\\bas )if|(?:as|so) long as"
	+ "|for (?:the next |up to )?(?:\\d+|one|an?|ten) (?:minute|hour|round|turn|day)s?"
	+ "|(?:re)?actions?|expend|spend|sacrifice|choose|chosen|choice|one of|following|this turn|that (?:attack|turn))\\b", "i");
/** Where a part with its own subject starts. "10 + your Dexterity modifier and your Wisdom modifier" is one part. */
const NEW_SUBJECT = /(?:[,;](?: and)?|(?<=[a-z)]) and) (?=you\b)|[,;](?: and)? (?=your\b(?! [a-z]+ modifier\b))/i;
const THING = "(?:resistance|immunity|immune|vulnerability|advantage|proficiency|an? [a-z-]+(?: and an? [a-z]+)? speed\\b"
	+ "|(?:darkvision|blindsight|tremorsense|truesight) out to\\b|an? [+-]\\d+ bonus)";
/** Where a part starts that has the subject of the one before it. */
const SAME_SUBJECT = new RegExp(`,?(?: and|(?<=,)) (?=(?:(?:gain|have|are) )?${THING}|add your\\b`
	+ "|(?:can|can['’]t|cannot|learn|do not|don['’]t)\\b)", "i");

/** The words in front of a part without a subject. `before` is the start of the part before it. */
function withSubject (part) {
	if (/^your?\b/i.test(part)) return part;
	if (/^immune\b/i.test(part)) return `you are ${part}`;
	return /^(?:gain|have|are|add|can|can['’]t|cannot|learn|do not|don['’]t)\b/i.test(part) ? `you ${part}` : `you gain ${part}`;
}

/** The parts of a sentence, or an empty list when it has only one or when some words can limit all of them. */
export function clausesOf (text) {
	if (BINDS_ALL.test(text) || !/^your?\b/i.test(text)) return [];
	const parts = text.split(NEW_SUBJECT).flatMap(part => part.split(SAME_SUBJECT)).map(part => part.trim()).filter(Boolean);
	return parts.length > 1 ? parts.map(withSubject) : [];
}

/** "You can breathe water", "you have advantage on checks", "you learn a spell": such a part binds no other one. */
const BINDS_NOTHING = /^you (?:gain|have|learn|know|ignore|are|can(?:['’]t|not)? (?:also )?(?:breathe|see|speak|climb|hold|stick|hover|understand|be)|no longer|do not|don['’]t)\b/;
export const bindsNothing = clause => BINDS_NOTHING.test(lc(clause));
