// How often a character can use an item, when only its text says it: "Once used, it can't be used again until the next
// dawn." The data has a field only for charges. A limit in another form gives nothing: no counter is better than a wrong one.
import {blocksOf, plainTexts, READING} from "./feature-text.js";
import {stockOf} from "./item-stock.js";
import {numberOf} from "./number-words.js";
import {itemCharges} from "./uses/item-charges.js";
import {lc} from "../util.js";

const COUNT = "(two|three|four|five|six|seven|eight|nine|ten|\\d{1,2})";
const REST = "(?:(?:you|the wielder|the wearer) (?:have )?(?:finish|take|complete)(?:es|ed)? |(?<=\\bafter ))"
	+ "(a short or long rest|a long or short rest|a short rest|a long rest)";
const AMOUNT = `(?:\\d+(?:d\\d+)?(?: \\+ \\d+)?|${COUNT.slice(1, -1)}|an?|one)`;
const TIME = `${AMOUNT} (?:hours?|days?|weeks?|months?|years?)`;
/** "Until 7 days have passed", "until dawn seven days later" */
const DAYS = `(?:(?:at least )?${TIME} (?:have|has) (?:passed|elapsed)|dawn ${TIME} later)`;
const DAWN = "(?:the )?(next (?:dawn|dusk|sunrise|sunset|midnight|day)|following dawn)";
const UNTIL = `(?:again )?(?:in this way |this way |to do so )?(?:again )?(?:until (?:after )?(?:${DAWN}|${REST}|(${DAYS}))|(for (?:another )?${TIME}))`;
/** Another creature has the limit, or something else than the item. */
const OTHER = "(?!(?:a|an|that|each|the|its) (?:creature|target|humanoid|ally|curse|spell's|effect)\\b)";
const CANT = "(?:can't|can not|may not|shouldn't) ";
/** "it can't be used", "you can't use this property", "the horn can't be blown", "it can't do so" */
const SUBJECT = `(?:${OTHER}|(?=a set of ))(?:it|you|they|(?:this|these|the|that|a set of) [a-z' -]{2,60}?)`;
const NOT_AGAIN = `${SUBJECT} ${CANT}(?!be (?:affected|targeted|charmed|frightened)\\b|benefit from an? (?:short|long) rest\\b)[a-z' ,-]{2,90}? ?${UNTIL}`;
/** "Once you have used it three times, ", "Once three objects have been pulled from the bag, " */
const AFTER = `(?:(?:once|after|when) (?:(?:${COUNT} [a-z' -]{3,60}|[^.;:]{2,120}? ${COUNT} times)|[^.;:]{2,200}?)(?:, |(?<=\\bin this way) )|once used )`;

const A_REST = "(a short or long rest|a long rest|a short rest)";
const OFTEN = `(once|twice|(?:${COUNT.slice(1, -1)}) times)`;
const numberOfTimes = text => ({__proto__: null, once: 1, twice: 2})[text] || numberOf(text.replace(" times", ""));

/** The groups of UNTIL. */
const timeOf = ([dawn, rest, days, time]) => ({dawn, rest, days, time});

const LEAD = "(?:regardless of [^.;:]{3,80}, |in either case, |whether or not [^.;:]{3,80}, |then |if the target [^.;:]{3,40}, )?";
const complete = text => new RegExp(`^${LEAD}${text}[.;]?"?$`);
const LIMITED = [
	[
		complete(`${AFTER}${NOT_AGAIN}(?:(?:,| when| or until| and a new) .{1,140})?`),
		([many, times, ...when]) => ({count: numberOf(many || times) || 1, ...timeOf(when)}),
	],
	[complete(`${NOT_AGAIN}(?: when .{1,80})?`), when => ({count: 1, ...timeOf(when)})],
	// "You choose the direction of the light when you use this property, which can't be used again until the next dawn."
	[complete(`[^.;:]{3,200}? you use (?:it|this [a-z]+), which can't be used ${UNTIL}`), when => ({count: 1, ...timeOf(when)})],
	// "Once this property has been used, it can't be used again, and the medal becomes nonmagical."
	[/^once this [a-z]+ (?:has been|is) used, it can't be used again(?:,? and .{3,100})?\.$/, () => ({count: 1, time: true})],
	// "The scarf can be thrown in this way 3 times, and it regains all expended uses daily at dawn."
	[
		new RegExp(`^(?:[^.;:]{3,90}? )?(?:can|may) (?:be |deal )[^.;:]{3,90}? ${OFTEN}(?: \\([^)]{3,40}\\))?,? `
			+ "(?:and (?:(?:it|the [a-z' -]{2,40}?) )?regains?|regaining) (?:all )?(?:of its )?expended uses "
			+ "(?:daily |each day )?at (?:the next )?(?:dawn|dusk)\\.$"),
		([number]) => ({count: numberOfTimes(number), dawn: true}),
	],
	// "Twice per day you can use your action to activate this cube", "three times per day, you can"
	[
		new RegExp(`^(?:additionally, as an? [a-z ]{3,20} )?${OFTEN} (?:per|a|each) day,? (?:when [^.;:]{3,80}, )?you can .{5,300}$`),
		([number]) => ({count: numberOfTimes(number), dawn: true}),
	],
	[/^(?:once per week, you can .{5,300}|(?:this|the) [a-z' -]{3,40} can only be used once per week)\.$/, () => ({count: 1, time: true})],
	[
		new RegExp(`\\b(?:can be used) ${OFTEN} per day and recharges at (?:midnight|dawn|dusk)\\.$`),
		([number]) => ({count: numberOfTimes(number), dawn: true}),
	],
	[complete(`[^.;:]{3,200}?,? (?:and|but|after which) ${NOT_AGAIN}`), when => ({count: 1, ...timeOf(when)})],
	// "but once you return to your normal form, you can't use it again until after a long rest"
	[complete(`[^.;:]{3,200}?,? (?:and|but) once [^.,;:]{2,80}, ${NOT_AGAIN}`), when => ({count: 1, ...timeOf(when)})],
	// "Once you use this feature, you must finish a Long Rest before you can use it again."
	[new RegExp(`^once you use (?:it|this [a-z]+), you must finish ${A_REST} before you can (?:use it|do so) again\\.$`), ([rest]) => ({count: 1, rest})],
	// "You can use this feature again at the end of a Short, or Long Rest."
	[
		/^you can use (?:it|this [a-z]+) again (?:at the end of|after|when you finish) a ((?:short,? or )?long rest|short rest)\.$/,
		([rest]) => ({count: 1, rest}),
	],
	// "You can create a copy of yourself as an Action twice per long rest."
	[
		new RegExp(`^[^.;:]{0,120}?\\b(?:you can|can be used) [^.;:]{0,120}?\\b${OFTEN} `
			+ "(?:per|between|every|each) ((?:short or )?long rest|short rest|rests)\\.$"),
		([number, rest]) => ({count: numberOfTimes(number), rest: rest === "rests" ? "a short or long rest" : rest}),
	],
	[/^(?:\(1\/day\)|once (?:per|a|each) (?:day|dawn),?) (?=[a-z]).{5,300}$/, () => ({count: 1, dawn: true})],
	// "Once before you finish a Long Rest, you can replace a roll with this result."
	[/^(?:as an? [a-z ]{3,20} )?once (?:before you finish|per) (?:a |your next )?((?:short or )?long rest|short rest), you can .{5,300}$/, ([rest]) => ({count: 1, rest})],
	[
		new RegExp(`^(?:this|the) [a-z' -]{3,40} can be used (?:up to )?${COUNT} times (?:per|a|each) day\\.$`),
		([count]) => ({count: numberOf(count), dawn: true}),
	],
	[
		new RegExp(`^you can (?:use|do) (?:this [a-z]+|it|so) (?:up to )?(?:(once)|(twice)|${COUNT} times) (?:per|a|each) day\\.$`),
		([once, twice, count]) => ({count: (once && 1) || (twice && 2) || numberOf(count), dawn: true}),
	],
];

const COMES_BACK = "(?:(?:(?:it|the [a-z' -]{2,40}?) )?(?:regains? (?:all |all of )?(?:its )?(?:expended |spent )?uses|expended uses recharge)"
	+ " (?:daily |each day |every day )?at (?:the next )?dawn|it then ceases to function until the next dawn, when it regains all its uses)";
/** What stands before the number. */
const USED = "(?:used|do so|has|(?:create|conjure|use)(?: [a-z' -]{2,40})?)";
/** A number of uses in one sentence, and when they come back in the same one or in the next one. */
const COUNTED = new RegExp(`(?:^|\\. )(?:[^.;:]{2,120}? )?${USED} (?:up to )?${COUNT} (?:times|uses|copies)`
	+ `(?: per day)?(?:,? and |\\. )${COMES_BACK}\\.?$`);

/** "You can use this property a number of times equal to your Proficiency Bonus, regaining all expended uses when you finish a Long Rest." */
const OF_BONUS = new RegExp("(?:^|[.] )you can (?:use|cast|do) [^.;:]{2,60}? a number of times equal to your proficiency bonus"
	+ `(?:,? and|,|[.]) (?:you )?regain(?:ing)? all (?:expended )?uses when you finish ${A_REST}[.]$`);
/** "These properties can be used a combined total of three times and regain all expended uses daily at dawn." */
const IN_TOTAL = new RegExp(`\\bcan be used a (?:combined )?total of ${COUNT} times,? and regain all expended uses daily at dawn[.]$`);
/** "It can hold up to 4 uses at a time and regains 1d4 expended uses daily at dawn." The player counts them back. */
const HOLDS = new RegExp(`\\bcan hold up to ${COUNT} uses at a time and regains \\d+d\\d+ expended uses daily at dawn[.]$`);
/**
 * "These bracers have six charges, and regain all expended charges each day at dawn", "The banner has 3 charges and regains 1d3 expended
 * charges daily at dawn".
 */
const CHARGES = new RegExp(`\\b(?:has|have) (?:a (?:collective|combined|total of) )?${COUNT} charges,? `
	+ "and regains? (all|\\d+d\\d+(?: ?\\+ ?\\d+)?) expended charges "
	+ "(?:daily|each day) at (?:dawn|dusk|noon|midday|midnight)[.]$");

/**
 * What an item measures in something else than uses: [form, match => {count, unit, ...time}]. "The ring can store up to 5 levels worth of spells at a
 * time", "When the boots' property has been used for a total of 10 minutes, the magic ceases to function until you finish a long rest."
 */
const MEASURES = [
	[
		new RegExp(`\\bcan (?:absorb and )?store up to ${COUNT} levels (?:worth )?of (?:spells|energy)\\b`),
		([count]) => ({count: numberOf(count), unit: "spell levels", isByHand: true}),
	],
	[
		new RegExp(`^once the [a-z]+ has canceled ${COUNT} levels of spells, it burns out\\b`),
		([count]) => ({count: numberOf(count), unit: "spell levels", isByHand: true}),
	],
	[new RegExp(`\\bcan store up to ${COUNT} spells in this way[.]$`), ([count]) => ({count: numberOf(count), unit: "spells", isByHand: true})],
	[new RegExp(`\\bward [^.;:]{3,60} that has ${COUNT} hit points\\b`), ([count]) => ({count: numberOf(count), unit: "hit points", isByHand: true})],
	[
		new RegExp(`^(?:additionally, [^.;:]{3,80}, and )?you gain ${COUNT} uses of the [a-z' -]{3,40} property\\b`),
		([count]) => ({count: numberOf(count), dawn: true}),
	],
	[
		new RegExp(`\\b(?:used (?:[a-z' ]{3,40} )?|glowed )for a total of ${COUNT} (minutes|hours), [^.;:]{3,60}? ${UNTIL}`),
		([count, unit, ...when]) => ({count: numberOf(count), unit, ...timeOf(when)}),
	],
	[
		new RegExp(`\\bdeduct the time [^.;:]{3,60} in increments of 1 minute, from [^.;:]{3,40}'s maximum duration of ${COUNT} hours\\b`),
		([count]) => ({count: numberOf(count) * 60, unit: "minutes", isByHand: true}),
	],
	[
		new RegExp(`\\bfor up to ${COUNT} hours?, all at once or in several shorter [a-z]+, each (?:one )?using a minimum of 1 minute\\b`),
		([count]) => ({count: numberOf(count) * 60, unit: "minutes", isByHand: true}),
	],
];
/** "The thimble takes the damage instead. The thimble has 30 hit points." */
const TAKES_DAMAGE = /\btakes the damage instead\b/;
const OWN_HIT_POINTS = new RegExp(`^the [a-z' -]{3,30} has ${COUNT} hit points\\.?$`);
function measureOf (line, before = "") {
	const own = TAKES_DAMAGE.test(before) && OWN_HIT_POINTS.exec(line);
	if (own) return {count: numberOf(own[1]), unit: "hit points", recharge: "none", isMeasure: true};
	for (const [form, read] of MEASURES) {
		const match = form.exec(line);
		if (!match) continue;
		const {count, unit, isByHand, ...when} = read(match.slice(1));
		return {count, unit, recharge: isByHand ? "none" : rechargeOf(when), isMeasure: true};
	}
	return null;
}

/** When the uses come back. The player counts days by hand. */
function rechargeOf ({rest, days, time}) {
	if (days || time) return "none";
	if (!rest) return "day";
	return rest.includes("short") ? "short" : "long";
}

/** "Once a creature has benefited from this property, it can't benefit from it again for 1 hour." */
const OF_OTHERS = /^(?:once|after|when) (?:an?|any|the) (?:[a-z]+ )?(?:creature|target|fiend|devil)\b|\btimes in one day\b|\btry to\b/;

function limitOf (line, before, earlier) {
	const measure = measureOf(line, before || earlier);
	if (measure) return measure;
	const [, number] = COUNTED.exec(`${before} ${line}`) || COUNTED.exec(line) || [];
	if (number) return {count: numberOf(number), recharge: "day"};
	const [, rest] = OF_BONUS.exec(`${before} ${line}`) || OF_BONUS.exec(line) || [];
	if (rest) return {count: "pb", recharge: rechargeOf({rest})};
	const [, total] = IN_TOTAL.exec(line) || [];
	if (total) return {count: numberOf(total), recharge: "day"};
	const [, held] = HOLDS.exec(line) || [];
	if (held) return {count: numberOf(held), recharge: "none"};
	const [, charges, back] = CHARGES.exec(line) || [];
	if (charges) return {count: numberOf(charges), recharge: "day", isCharges: true, ...(back === "all" ? {} : {amount: back.replace(/ /g, "")})};
	for (const [form, read] of LIMITED) {
		const match = form.exec(line);
		if (match) {
			const limit = read(match.slice(1));
			if (limit.time && OF_OTHERS.test(line)) return null;
			return {count: limit.count, recharge: rechargeOf(limit), ...(limit.time ? {isForTime: true} : {})};
		}
	}
	return null;
}

/** One of several spells or runes has this limit, and each of the others has one of its own. */
const FOR_ONE_OF_THEM = /(?<!^once you use the [a-z' ]{3,60} property, )\b(?:that|the same|that same|each|chosen) (?:spell|rune|property|effect|power|damage type)\b|^(?:once|after|when) (?:you cast )?an? spell\b/;
const SPELL = /\{@spell ([^|}]{1,80})/g;

/**
 * The limits of one paragraph, with the names of the spells in it. `isForSpell`: the sentence is about a spell. `earlier` is the last
 * sentence of the paragraph before it.
 */
function limitsOf (lines, raw, earlier = "") {
	const spells = [...raw.matchAll(SPELL)].map(([, name]) => lc(name));
	return lines.filter(line => !FOR_ONE_OF_THEM.test(line) || measureOf(line))
		.map((line, i, all) => ({line, limit: limitOf(line, all[i - 1] || "", earlier)}))
		.filter(({limit}) => limit)
		.map(({line, limit}) => (
			{...limit, isRaised: /^your ability to\b/.test(line), isForSpell: /\bcast\b|\bspells?\b/.test(line), spells}
		));
}

/** The limits of one part without the pauses such as "for 1 hour", if there is a real limit too. */
function withoutPauses (limits) {
	const real = limits.filter(({isForTime}) => !isForTime);
	return real.length ? real : limits;
}

/** "The four rings each contain 2 charges and regain all expended charges when you finish a Long Rest." */
const OF_EACH = /\bthe (two|three|four|five|six) ([a-z]{3,12})s each (?:contain|have|hold) (\d{1,2}) charges and regain all expended charges when you finish a (short|long) rest\b/;
/** The charges of several things that are one item, with a counter for each. */
function usesOfEach (entries) {
	const found = plainTexts(entries).map(text => OF_EACH.exec(lc(text))).find(Boolean);
	if (!found) return [];
	const [, things, name, count, rest] = found;
	return Array.from({length: numberOf(things)}, (_, i) => ({part: `${name} ${i + 1}`, count: Number(count), recharge: rest}));
}

/** The limits that count: the only one, or the charges next to a use without a charge. */
function clearLimit (limits) {
	const charges = limits.filter(({isCharges}) => isCharges);
	return limits.length === 1 ? limits : charges.length === 1 ? charges : [];
}

const cache = new WeakMap();
/** All limits of a text: [{part, limits}]. */
function readParts (entries) {
	if (!Array.isArray(entries)) return [];
	let hit = cache.get(entries);
	if (hit) return hit;
	const byPart = new Map();
	for (const {name, texts, raw} of blocksOf(null, entries, READING.uses)) {
		const part = name || null;
		byPart.set(part, [...(byPart.get(part) || []), ...texts.flatMap((lines, i) => limitsOf(lines, raw[i], texts[i - 1]?.at(-1)))]);
	}
	hit = [...byPart].map(([part, limits]) => ({part, limits}));
	cache.set(entries, hit);
	return hit;
}

/**
 * The limits in the entries of an item: [{part, count, recharge, unit?, amount?}].
 * `unit` says what the number counts, when it is no use, such as "minutes". `amount` is what a new day gives back, when
 * it is not everything. `part` is the name of the block with the limit, or
 * null. A block with two limits gives only its charges, because nobody can say which use has which limit. `counted` are the names of
 * the spells that have a counter from the data already: what the text says about them does not count again.
 * `count` is "pb" for the proficiency bonus. `hasCharges`: the data has the charges of the item, so the text does not count them again.
 * An item without a limit can have a stock that the player uses up, see item-stock.js.
 * A pause such as "for 1 hour" gives way to a limit such as "until the next dawn" in the same block.
 */
export function itemUses (entries, counted = new Set(), {hasCharges = false} = {}) {
	const isNew = ({isForSpell, spells, isCharges, isMeasure}) => isMeasure || (!(isCharges && hasCharges)
		&& (!counted.size || !(isForSpell || spells.some(name => counted.has(name)))));
	const parts = readParts(entries).map(({part, limits}) => ({part, limits: withoutPauses(limits.filter(isNew))}));
	// "Your ability to gain a bonus can be used three times between rests": the better state of the item changes the number before it.
	const last = parts.findLastIndex(({limits}) => limits.some(({isRaised}) => isRaised));
	const stock = !hasCharges && parts.every(({limits}) => !limits.length) && stockOf(entries);
	if (stock) return [{part: null, recharge: "none", ...stock}];
	const found = parts.slice(Math.max(0, last)).flatMap(({part, limits}) => clearLimit(limits)
		.map(({count, recharge, unit, amount}) => ({part, count, recharge, ...(unit ? {unit} : {}), ...(amount ? {amount} : {})})));
	if (found.length || hasCharges) return found;
	const charges = parts.every(({limits}) => !limits.length) && itemCharges(entries);
	return charges ? [{part: null, ...charges}] : usesOfEach(entries);
}
