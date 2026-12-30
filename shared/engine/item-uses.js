// How often a character can use an item, when only its text says it: "Once used, it can't be used again until the next
// dawn." The data has a field only for charges. A limit in another form gives nothing: no counter is better than a wrong one.
import {blocksOf, READING} from "./feature-text.js";
import {numberOf} from "./text-grants.js";
import {lc} from "../util.js";

const COUNT = "(two|three|four|five|six|seven|eight|nine|ten|\\d{1,2})";
const REST = "(?:you|the wielder|the wearer) (?:have )?(?:finish|take|complete)(?:es|ed)? (a short or long rest|a long or short rest|a short rest|a long rest)";
const DAYS = `(?:(?:at least )?(?:\\d+(?:d\\d+)?(?: \\+ \\d+)?|${COUNT.slice(1, -1)}) (?:days?|hours?) (?:have|has) (?:passed|elapsed))`;
const DAWN = "(?:the )?(next (?:dawn|dusk|sunrise|sunset|midnight|day)|following dawn)";
const UNTIL = `(?:again )?(?:in this way |this way |to do so )?(?:again )?until (?:after )?(?:${DAWN}|${REST}|(${DAYS}))`;
/** Another creature has the limit, or something else than the item. */
const OTHER = "(?!(?:a|an|that|each|the|its) (?:creature|target|humanoid|ally|curse|spell's|effect)\\b)";
const CANT = "(?:can't|can not|may not|shouldn't) ";
/** "it can't be used", "you can't use this property", "the horn can't be blown", "it can't do so" */
const SUBJECT = `${OTHER}(?:it|you|they|(?:this|these|the|that) [a-z' -]{2,60}?)`;
const NOT_AGAIN = `${SUBJECT} ${CANT}(?!be (?:affected|targeted|charmed|frightened)\\b)[a-z' ,-]{2,90}? ?${UNTIL}`;
/** "Once you have used it three times, ", "Once three objects have been pulled from the bag, " */
const AFTER = `(?:once|after|when) (?:(?:${COUNT} [a-z' -]{3,60}|[^.;:]{2,120}? ${COUNT} times)|[^.;:]{2,200}?), `;

const complete = text => new RegExp(`^(?:regardless of [^.;:]{3,80}, |in either case, |whether or not [^.;:]{3,80}, )?${text}[.;]?$`);
const LIMITED = [
	[complete(`${AFTER}${NOT_AGAIN}(?:, .{1,120})?`), ([many, times, dawn, rest, days]) => ({count: numberOf(many || times) || 1, dawn, rest, days})],
	[complete(`${NOT_AGAIN}`), ([dawn, rest, days]) => ({count: 1, dawn, rest, days})],
	[complete(`[^.;:]{3,200}?,? (?:and|but|after which) ${NOT_AGAIN}`), ([dawn, rest, days]) => ({count: 1, dawn, rest, days})],
	[/^(?:\(1\/day\)|once (?:per|a|each) (?:day|dawn),?) (?=[a-z]).{5,300}$/, () => ({count: 1, dawn: true})],
	[
		new RegExp(`^(?:this|the) [a-z' -]{3,40} can be used (?:up to )?${COUNT} times (?:per|a|each) day\\.$`),
		([count]) => ({count: numberOf(count), dawn: true}),
	],
	[
		new RegExp(`^you can (?:use|do) (?:this [a-z]+|it|so) (?:up to )?(?:(once)|(twice)|${COUNT} times) (?:per|a|each) day\\.$`),
		([once, twice, count]) => ({count: (once && 1) || (twice && 2) || numberOf(count), dawn: true}),
	],
];

/** When the uses come back. The player counts days by hand. */
function rechargeOf ({rest, days}) {
	if (days) return "none";
	if (!rest) return "day";
	return rest.includes("short") ? "short" : "long";
}

function limitOf (line) {
	for (const [form, read] of LIMITED) {
		const match = form.exec(line);
		if (match) {
			const limit = read(match.slice(1));
			return {count: limit.count, recharge: rechargeOf(limit)};
		}
	}
	return null;
}

/** One of several spells or runes has this limit, and each of the others has one of its own. */
const FOR_ONE_OF_THEM = /\b(?:that|the same|each|chosen) (?:spell|rune|property|effect|power)\b|^(?:once|after|when) (?:you cast )?an? spell\b/;
const SPELL = /\{@spell ([^|}]{1,80})/g;

/** The limits of one paragraph, with the names of the spells in it. `isForSpell`: the sentence is about a spell. */
function limitsOf (lines, raw) {
	const spells = [...raw.matchAll(SPELL)].map(([, name]) => lc(name));
	return lines.filter(line => !FOR_ONE_OF_THEM.test(line)).map(line => ({line, limit: limitOf(line)})).filter(({limit}) => limit)
		.map(({line, limit}) => ({...limit, isForSpell: /\bcast\b|\bspells?\b/.test(line), spells}));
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
		byPart.set(part, [...(byPart.get(part) || []), ...texts.flatMap((lines, i) => limitsOf(lines, raw[i]))]);
	}
	hit = [...byPart].map(([part, limits]) => ({part, limits}));
	cache.set(entries, hit);
	return hit;
}

/**
 * The limits in the entries of an item: [{part, count, recharge}]. `part` is the name of the block with the limit, or
 * null. A block with two limits gives none, because nobody can say which use has which limit. `counted` are the names of
 * the spells that have a counter from the data already: what the text says about them does not count again.
 */
export function itemUses (entries, counted = new Set()) {
	const isNew = ({isForSpell, spells}) => !counted.size || !(isForSpell || spells.some(name => counted.has(name)));
	const parts = readParts(entries).map(({part, limits}) => ({part, limits: limits.filter(isNew)}));
	return parts.filter(({limits}) => limits.length === 1).map(({part, limits: [{count, recharge}]}) => ({part, count, recharge}));
}
