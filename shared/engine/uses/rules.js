// The sentences that limit the uses of a feature, each one complete and in the usual words of wording.js. A rule reads
// {times, rest}: a text of TIMES and a text of REST. The number and the rest can also stand in two sentences.
import {numberOf} from "../number-words.js";
import {AMOUNT, BONUS, COUNT, SEVERAL, TIMES, countOf, numberIn} from "./amounts.js";
import {CASTING, isCasting} from "./casting.js";
import {
	AGAIN, ALL_BACK, ALL_EXPENDED, ANYTHING, AT_LEVEL, AT_REST, CAN, DO, PAY, PER_REST, REST, THIS, USE_AGAIN, USE_IT, complete,
} from "./phrases.js";

// ---------- What a match says. The groups of the sentence stand in this order. ----------

const oneUse = ([, rest, otherRest]) => ({times: "once", rest: rest || otherRest});
/** The first group has the verb that the sentence repeats. */
const oneUseOfVerb = ([, , rest]) => ({times: "once", rest});
const numberAndRest = ([, times, rest, otherRest]) => ({times, rest: rest || otherRest});
const onlyNumber = ([, times]) => ({times});
const onlyRest = ([, rest]) => ({rest});
/** "again" without a number: one use, when no other sentence has a number. */
const restAfterOneUse = ([, rest]) => ({rest, isSingle: true});
/** "a number of times per long rest equal to your proficiency bonus": the rest stands inside the number. */
const numberAroundRest = ([, rest, amount]) => ({times: `a number of times equal to ${amount}`, rest});
const orCasting = read => match => ({...read(match), isCast: isCasting(match[0])});

// ---------- One use ----------

/** An event of the feature itself, such as "once this feature turns a failure into a success". */
const ONCE_IT = "(?:once|after) (?:this (?:feature|trait)|the saving throw)"
	+ "(?:(?!\\b(?:either|one of|each|creature|target)\\b)[^,.:;]){1,60}";
/** Another way to be ready again, which the player marks by hand. */
const OR_ELSE = "(?: or (?:destroy|expend|spend) [^.]{1,120})?";

const ONE_USE = [
	// "Once you use this feature, you can't use it again until you finish a long rest."
	[`(?:(?:once|after|when) you(?:'ve)? ${DO}, |once you(?:'ve| have) reached th(?:is|at) limit, )?${AGAIN}${PAY}`, oneUse],
	[`${ONCE_IT}, ${AGAIN}${PAY}`, oneUse],
	// "Once you use this trait, you can't do so again until you finish 1d4 long rests." The player counts the rests.
	[`once you ${DO}, you can't ${USE_IT} again until you finish \\d*d\\d+ (?:short|long) rests`, () => ({times: "once", rest: "work"})],
	// "The bond lasts for 1 hour, and once you forge it, you can't do so again until you finish a long rest."
	[`[^.;:]{1,200}, and once you ${DO}, ${AGAIN}`, oneUse],
	// "Once you use this feature, you can't use it again until you score a critical hit or until you finish a short rest."
	[`(?:once|after) you ${DO}, you can't ${USE_IT} again until you `
		+ `(?!finish\\b)[^.]{1,120}? or (?:until )?(?:you )?finish ${REST}`, oneUse],
	[`if you target multiple creatures in this way, ${AGAIN}`, oneUse],
	// "Once you create the ward, you can't create it again until you finish a long rest."
	[
		"(?:once|after|when) you ([a-z]+) (?:this|the|your) (?:(?!\\b(?:twice|times)\\b)[a-z' ]){2,40}, "
		+ `you can't \\1(?: it)? again until you (?:finish|take) ${REST}${PAY}`,
		oneUseOfVerb,
	],
	[`(?:once|after) you ${DO}, you must [^,.:;]{1,60} or (?:finish|take) ${REST} before ${USE_AGAIN}`, oneUse],
	[`after using ${THIS}, you must (?:finish|take) ${REST} before (?:doing so|using it),? again`, oneUse],
	[`to use ${THIS} again, you must (?:finish|take) ${REST}${OR_ELSE}`, oneUse],
	// "If the attack hits, it deals its normal damage, and you can't use this trait again until you finish a long rest."
	[`if the attack hits, [^.]{1,240},? and ${AGAIN}`, oneUse],
	[`you can ${DO} once, and you regain the ability to do so when you finish ${REST}`, oneUse],
	// "After you cast either spell in this way, you can't use this feature again until you finish a long rest."
	[`(?:once|after) you cast (?:either|any|one) [^,.:;]{1,60}, you can't use ${THIS} again until you (?:finish|take) ${REST}`, oneUse],
	[`once this magic is triggered, no creature can benefit from it until you finish ${REST}`, oneUse],
	// "Once you capture a shadow with this feature, you can't capture another one with it until you finish a long rest."
	[
		`once you ([a-z]+) [^,.:;]{1,60} with ${THIS}, you can't \\1 another(?: one)? with it until you (?:finish|take) ${REST}`,
		oneUseOfVerb,
	],
];

/** The sentence also says what the player does: "You sing, and you can't use this feature again until you finish a long rest." */
const ONE_USE_AFTER_TEXT = [
	[`${ANYTHING}{1,400}?,? (?:and|but|after which|at which point),? (?:then )?${AGAIN}${PAY}`, oneUse],
	// "If you do, you can't sing in this way again until you finish a long rest."
	[
		`(?:if|once|when|after) you do(?: so)?, you can't (?!cast\\b)[a-z]+ ${ANYTHING}{1,60} again until you finish ${REST}${PAY}`,
		oneUse,
	],
	[`(?:once|after|when) ${ANYTHING}{1,120}, ${AGAIN}${PAY}`, oneUse],
];

// ---------- A number and a rest in one sentence ----------

const ONE_ON_SHORT = "regain (?:one|1|a) (?:of (?:your|its) )?(?:expended |spent )?uses? (?:of it )?when you finish a short rest,? and "
	+ "(?:you )?(?:regain )?all (?:of them|(?:of )?(?:your )?(?:expended |spent )?uses|expended uses) (?:of it )?"
	+ "(?:when you finish|after|on) a long rest";
const PER_TURN = "(?: but only once per turn| \\(but no more than once per turn\\))?";
/** The first uses are free, and the player pays for more. */
const AT_NO_COST = "(?: (?:at no cost|for free|with no penalty|without penalty))?"
	+ "(?:(?:,? (?:unless|or)|[,;]? (?:after (?:that|which)|at which point|additional uses)\\b),? [^.]{1,160})?";

const ONE_OF_THEM = "(?:one of (?:these|the) [a-z ]{3,30}|an? [a-z' -]{3,30})";
/** Each block of the feature with a name has these uses for itself. */
const EACH = [
	[`once you use ${THIS} a second time, you can't use it again until you finish ${REST}`, ([, rest]) => ({times: "twice", rest})],
	// "You can use one trick each turn, and once you use a trick, you can't use that trick again until you finish a long rest."
	[
		`(?:you can use [^,.]{3,40} (?:each|per) turn, and )?once you use ${ONE_OF_THEM}, `
		+ `you can't use that [a-z ]{3,30} again until you finish ${REST}`,
		([, rest]) => ({times: "once", rest, isEach: true}),
	],
	[`you can use each [a-z]{3,20} ${TIMES},? and (?:you )?${ALL_BACK} ${AT_REST}`, ([, times, rest]) => ({times, rest, isEach: true})],
];

const NUMBER_AND_REST = [
	// "You can use this feature twice, and you regain all expended uses when you finish a long rest."
	[
		`(?:you can use ${THIS} only once per turn, )?you can ${DO} ${TIMES}${PER_TURN},? and (?:you )?${ALL_BACK} ${AT_REST}`,
		numberAndRest,
	],
	[
		`you can ${DO} ${TIMES},? regaining ${ALL_EXPENDED} ${AT_REST}(?:, and you can use it no more than once per turn)?`,
		numberAndRest,
	],
	// "This benefit can be used twice, and all expended uses are restored when you finish a long rest."
	[
		`(?:(?:this|the) [a-z]+ can be used|you can use ${THIS}) ${TIMES}, and all expended uses are restored ${AT_REST}`,
		numberAndRest,
	],
	// "When you finish a long rest, roll two d20s and record the numbers rolled.": each number can be used once
	[
		`when(?:ever)? you finish ${REST}, (?:you roll|the (?:dm|gm) rolls|roll) (an?|one|two|three) \\d?d20s?(?: and an? d\\d+ in secret)?,? `
			+ "and records? [^.]{1,120}",
		([, rest, count]) => ({times: {count: numberOf(count) || 1}, rest}),
	],
	// "You can use this trait a number of times per long rest equal to your proficiency bonus."
	[`you can (?:use ${THIS}|do so) a number of times ${PER_REST} equal to (your ${BONUS})`, numberAroundRest],
	[`you can (?:use ${THIS}|do so) ${TIMES} ${PER_REST}`, numberAndRest],
	// "You have a number of uses of this feature equal to your wisdom modifier, and regain all expended uses when …"
	[
		`you have a number of uses of ${THIS} equal to ${AMOUNT}(?:,? and (?:you )?${ALL_BACK} when you finish ${REST})?`,
		([, amount, rest]) => ({times: `a number of times equal to ${amount}`, rest}),
	],
	// "You can use this effect once, and you regain it when you finish a short rest."
	[`you can use ${THIS} once, and (?:you )?regain it when you finish ${REST}`, oneUse],
	[
		`you have (one|two|three|four) uses? of ${THIS}, and you ${ALL_BACK} when you finish ${REST}`,
		([, count, rest]) => ({times: {count: numberOf(count)}, rest}),
	],
	// "Once per long rest, you can sing."
	[`(once|${COUNT.slice(1, -1)}) ${PER_REST},? (?:${ANYTHING}{1,200}, )?(?:when |if )?you ${ANYTHING}{3,500}`, orCasting(numberAndRest)],
	// "You can sing once per long rest."
	[`${CAN} ${TIMES} ${PER_REST}${AT_NO_COST}`, orCasting(numberAndRest)],
	[`you can ${DO} a number of times ${PER_REST} equal to ${AMOUNT}`, numberAroundRest],
	[`you have ${TIMES.replaceAll("times", "uses")} ${PER_REST}`, numberAndRest],
	[`you can (?:use ${THIS}|do so) ${COUNT} between rests`, ([, times]) => ({times, rest: "a rest"})],
	[`${CAN} ${TIMES}(?: per day)?, (?:and (?:you )?regain|regaining) ${ALL_EXPENDED} ${AT_REST}`, numberAndRest],
	// "You can use this feature twice, and you must finish a long rest before you can do so again."
	[`${CAN} ${TIMES}(?:,| and|, and|, but|, after which) ${AGAIN}`, numberAndRest],
	[`${CAN} ${TIMES},? and (?:you )?regain the ability to do so when you finish ${REST}`, numberAndRest],
	[`${CAN} ${TIMES},? and (?:you )?${ONE_ON_SHORT}`, ([, times]) => ({times, rest: "one"})],
	// "You can use this feature twice, you regain all expended uses when you finish a long rest."
	[`you can ${DO} ${TIMES}, you ${ALL_BACK} when you finish ${REST}`, numberAndRest],
	// "You can use this feature to retrieve a number of items equal to your proficiency bonus, and you regain all expended uses of it when …"
	[
		`you can use ${THIS} to [a-z]+ a number of [a-z' -]{3,30} equal to ${AMOUNT}, and (?:you )?${ALL_BACK} when you finish ${REST}`,
		([, amount, rest]) => ({times: `a number of times equal to ${amount}`, rest}),
	],
	// "Once you use this feature three times, you can't do so again until you finish a long rest."
	[`once you (?:use ${THIS}|do so) ${COUNT}, ${AGAIN}`, numberAndRest],
];

// ---------- More uses at a higher level, as `steps` with [level, count] ----------

const REST_AGAIN = "(?:per rest|between rests)";
const STEP = "\\w+ at (?:[a-z' -]{3,30} level )?\\d+";
const stepsIn = text => [...text.matchAll(/(\w+) at (?:[a-z' -]+ )?(\d+)/g)].map(([, count, level]) => [Number(level), numberOf(count)]);

const GROWTH = [
	// "You have three uses per long rest, increasing to four at bard level 6 and five at 14."
	[
		`you (?:have|share) (\\w+) uses ${PER_REST}, increasing to ((?:${STEP}(?:, and |, | and )?){1,4})`,
		([, count, rest, steps]) => (numberOf(count) ? {times: {count: numberOf(count)}, rest, steps: stepsIn(steps)} : null),
	],
	// "At 17th level, you can use this feature twice per long rest."
	[
		`${AT_LEVEL}, you can (?:use ${THIS}|use it|do so) ${COUNT}(?: ${PER_REST})?(?:, but only once (?:on the same|per) turn)?`,
		([, level, count]) => ({steps: [[Number(level), countOf(count)]]}),
	],
	[
		`${AT_LEVEL}, you can use ${THIS} ${COUNT} ${REST_AGAIN}, and ${AT_LEVEL}, you can (?:do so|use it) ${COUNT} ${REST_AGAIN}`,
		([, level, count, nextLevel, nextCount]) => ({steps: [[Number(level), countOf(count)], [Number(nextLevel), countOf(nextCount)]]}),
	],
	// "When you reach character level 5, you can use your level 3 trait a number of times equal to your proficiency bonus, and …"
	[
		`when you reach character level (\\d+), you can use your level \\d+ trait ${TIMES}, and you ${ALL_BACK} when you finish ${REST}`,
		([, level, times]) => ({steps: [[Number(level), numberIn(times)]]}),
	],
	// "You have two uses of this feature, and you gain an additional use when you reach certain levels: 11th level (three uses)"
	[
		`you have (two|three|four) uses of ${THIS}, and you gain an additional use(?: of it)? when you reach certain levels in this class: ([^.]{5,120})`,
		([, count, later]) => ({
			times: {count: numberOf(count)},
			steps: [...later.matchAll(/(\d+)(?:st|nd|rd|th) level \((\w+) uses\)/g)].map(([, level, more]) => [Number(level), numberOf(more)]),
		}),
	],
	// "When you reach fighter level 15, you gain another use of this feature."
	[
		`(?:when you reach (?:[a-z' -]{3,30} )?level (\\d+)|${AT_LEVEL}), you gain (?:another|one additional|an additional) use(?: of ${THIS})?`,
		([, level, other]) => ({oneMoreAt: [Number(level || other)]}),
	],
	// "You can use this feature twice at 6th level and three times at 14th level."
	[
		`you can (?:use ${THIS}|use it|do so) ${COUNT} (?:${PER_REST} )?${AT_LEVEL}(?:,? and ${COUNT} (?:${PER_REST} )?${AT_LEVEL})?`,
		([, count, , level, nextCount, , nextLevel]) => ({
			steps: [[Number(level), countOf(count)], ...(nextLevel ? [[Number(nextLevel), countOf(nextCount)]] : [])],
		}),
	],
];

// ---------- The number or the rest alone ----------

/** Words behind the number that do not change it. */
const NOT_ALWAYS = `(?:${[
	", but you can (?:do so|use it) no more than once (?:per|on a) (?:turn|roll)", ",? but no more than once per damage roll",
	", but a use is expended only if [^,.]{1,40}", ", expending one use for each [^,.]{1,60}",
].join("|")})?`;

const ONE_OF_BOTH = [
	[`you can add this damage ${TIMES}${NOT_ALWAYS}`, onlyNumber],
	// "You can drink a number of potions up to one plus your Constitution modifier. Once you reach this limit, ..."
	[`you can [a-z]+ a number of [a-z' -]{3,40} up to ${AMOUNT}`, ([, amount]) => ({times: `a number of times equal to ${amount}`})],
	[`once you reach this limit, you can't (?:benefit from|use|[a-z]+) (?:any )?more [a-z' -]{3,40} until you finish ${REST}`, onlyRest],
	// "You can use this feature again when you finish a long rest."
	[
		`you (?:can use ${THIS} again|regain (?:the )?(?:use of |ability to use )?${THIS}|regain the ability to do so) when you finish ${REST}`,
		restAfterOneUse,
	],
	// "You regain your expended blood well when you finish a long rest or when a creature takes 10 damage from you at one time."
	[
		"you regain your expended (?![a-z' ]*\\b(?:dice|points|charges|uses|slots)\\b)[a-z' ]{3,30} "
			+ `when you finish ${REST}(?: or when [^.]{1,160})?`,
		restAfterOneUse,
	],
	[`you regain your ability to use [^.,]{3,60} when you finish ${REST}`, restAfterOneUse],
	[`when you finish ${REST}, you regain the ability to [^.,]{3,60}`, onlyRest],
	[`you can ${USE_IT} again when you finish ${REST}`, restAfterOneUse],
	[`you can (?:use|take) ${THIS} ${DO}, and you can do so ${TIMES}`, onlyNumber],
	[`you can (?:(?:use|take) ${THIS}|do so) ${TIMES}${NOT_ALWAYS}`, onlyNumber],
	[`${CAN} ${SEVERAL}`, onlyNumber],
	[`you ${ALL_BACK} when you finish ${REST}`, onlyRest],
	[`when(?:ever)? you finish ${REST}, you ${ALL_BACK}`, onlyRest],
	[`you ${ONE_ON_SHORT}`, () => ({rest: "one"})],
];

/** The first rule for a sentence counts, so a more exact one stands before a more general one. */
export const RULES = complete([...CASTING, ...EACH, ...ONE_USE, ...GROWTH, ...NUMBER_AND_REST, ...ONE_USE_AFTER_TEXT, ...ONE_OF_BOTH]);
