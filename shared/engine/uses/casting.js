// Sentences that let the character cast a spell some times without a spell slot. Their counter has `isCast`, because the
// free use of a granted spell can have a counter already.
import {SEVERAL} from "./amounts.js";
import {ALL_BACK, ANYTHING, AT_REST, ONE_SPELL, REST, THIS, THIS_WAY} from "./phrases.js";

const WITH = `(?: (?:with|using|without) ${ANYTHING}{1,240})?`;
const IT_THIS_WAY = `cast (?:it|${ONE_SPELL})(?: ${THIS_WAY})?`;

/** Two groups at most, and one of them has the rest. */
const oneCast = ([, rest, otherRest]) => ({times: "once", rest: rest || otherRest, isCast: true});
/** The sentence is about two spells, and each of them has one use. */
const castEach = ([, rest]) => ({times: "twice", rest, isCast: true});

/** [sentence, match => {times, rest, isCast}] */
export const CASTING = [
	// "You can cast it once without a spell slot, and you regain the ability to cast it in this way when you finish a long rest."
	[
		`(?:in addition, )?you can (?:also )?cast ${ONE_SPELL} (?:once )?without [^.;]{0,60}\\bspell slots?\\b[^.;]{0,60}?,? (?:and|but) `
		+ `you (?:must (?:finish|take) ${REST} before you can cast it ${THIS_WAY} again|`
		+ `regain the ability to (?:do so|cast it ${THIS_WAY}) when you finish ${REST})`,
		oneCast,
	],
	// "Once you cast the spell with this trait, you can't do so in this way again until you finish a long rest."
	[`once you cast ${ONE_SPELL} with ${THIS}, you can't do so in this way again until you finish ${REST}`, oneCast],
	// "You can cast the glow spell once with this trait, and you regain the ability to do so when you finish a long rest."
	[
		`you can (?:also )?cast ${ANYTHING}{1,160} once\\b${ANYTHING}{0,120}?(?:;|,| and|, and|, but) (?:you )?`
		+ `(?:regain (?:the|your) ability to (?:do so|${IT_THIS_WAY}(?: again)?) when you finish ${REST}|`
		+ `must finish ${REST} before you can (?:do so|cast it(?: ${THIS_WAY})?) again)`,
		// "You can cast one spell once or sing once" is no cast alone.
		match => ({...oneCast(match), isCast: !/ or [^;,]* once\b/.test(match[0])}),
	],
	[`you can (?:also )?cast ${ANYTHING}{1,160} once${WITH}`, () => ({times: "once", isCast: true})],
	// "You can cast the glow spell a number of times equal to your wisdom modifier without using a spell slot."
	[`you can (?:also )?cast ${ANYTHING}{1,160} ${SEVERAL} without [^.]{3,160}`, ([, times]) => ({times, isCast: true})],
	// "You can cast either spell without expending a spell slot a number of times equal to your proficiency bonus, and you regain ..."
	[
		`you can (?:also )?cast (?:${ONE_SPELL}|either spell|either of them|each of (?:these|those) spells|(?:these|those) spells) `
		+ `without [^.;]{0,60}\\bspell slots? ${SEVERAL},? and (?:you )?${ALL_BACK} ${AT_REST}`,
		([, times, rest]) => ({times, rest, isCast: true, isShared: true}),
	],
	// "You can cast the glow spell once per day without using a spell slot."
	[
		`you can (?:also )?cast ${ANYTHING}{1,160} (once|${SEVERAL.slice(1, -1)}) per day(?: without ${ANYTHING}{1,120})?`,
		([, times]) => ({times, rest: "day", isCast: true}),
	],
	[`you regain the ability to do so when you finish ${REST}`, ([, rest]) => ({rest})],
	// "When you cast the spell in this way, the grove hums, and you can't cast it again until you finish a long rest."
	[`when you cast the spell in this way, [^.;]{1,200}, and you can't cast it again until you finish ${REST}`, oneCast],
	// "You can cast each spell once with this trait."
	[
		"you can (?:also )?cast (?:each|either|both)(?: of (?:these|those|the))?(?: two)?(?: spells?)? once(?: each)?"
		+ `(?: (?:with|using|without) ${ANYTHING}{1,120}?)?(?:,? and (?:you )?regain the ability to do so when you finish ${REST})?`,
		castEach,
	],
	[
		`once you cast either (?:spell|of (?:these|the) spells) (?:with ${THIS}|${THIS_WAY}), `
		+ `you can't cast that spell (?:with it|${THIS_WAY}) again until you finish ${REST}`,
		castEach,
	],
	[`you regain the ability to ${IT_THIS_WAY}(?: again)? when you finish ${REST}`, ([, rest]) => ({rest})],
	// "Once you cast a spell in this way, you can't do so again until you finish a long rest." The player picks the spell.
	[`once you cast a spell ${THIS_WAY}, you can't (?:do so|cast it) again until you (?:finish|complete) ${REST}`, oneCast],
	[
		`once you cast a spell (?:with|using) ${THIS}, you can't (?:do so|cast it) again until you (?:finish|complete) ${REST}`,
		match => ({...oneCast(match), isAnySpell: true}),
	],
	[`(?:once|after) you (?:cast|have cast) ${ONE_SPELL}, you must finish ${REST} before you can cast it (?:${THIS_WAY} )?again`, oneCast],
	[`after casting this spell, you must finish ${REST} before casting it again`, oneCast],
];

const CASTS = /\byou can (?:also )?cast\b/;
/** Whether a sentence with a number of uses is about casting: "Once per long rest, you can cast the glow spell." */
export const isCasting = sentence => CASTS.test(sentence);
