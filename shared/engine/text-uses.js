// How often a character can use a feature, when only the text of the feature says it. This module reads a small set of
// fixed sentences, like text-grants.js. A feature gets nothing when another sentence of its text also limits the uses,
// or when it spends the uses of another feature: no counter is better than a wrong one. The data is untrusted, so the
// walk and the length of a sentence have limits.
import {stripTags} from "../util.js";
import {numberOf, sentences} from "./text-grants.js";

const lc = s => String(s ?? "").toLowerCase();

const REST = "(a short or long rest|a long or short rest|a short rest or a long rest|a long rest)";
const THIS = "(?:this (?:feature|ability|trait|benefit|power|energy|action|bonus action|reaction|magic action)|the feature)";
const AGAIN = `(?:you can't (?:use|take|do) (?:it|so|${THIS}) again until you finish ${REST}|you must finish ${REST} before you can (?:use|take|do) (?:it|so|${THIS}) again)`;
/** One use, and the text then lets the player pay for more: "unless you expend a spell slot to use it again". */
const PAY = "(?:,? unless you (?:expend|spend|destroy) [^.]{1,120}|,? or (?:until you )?expend a spell slot[^.]{0,60})?";
const TIMES = "(once|twice|(?:two|three|four|five|six|\\d) times|a number of times equal to your (?:proficiency bonus|(?:strength|dexterity|constitution|intelligence|wisdom|charisma) modifier(?:,? \\((?:a )?minimum of (?:once|one|1)\\))?))";
/** What the player does. A word for one of several things, or a number, says that the limit is not for the whole feature. */
const DO = "(?:(?!\\b(?:either|one of|each|times|once|twice|level|cast an?|cast one|cast any)\\b)[^,.:;]){1,80}?";
const ALL_BACK = `regain (?:(?:all|any)(?: of)? )?(?:your )?expended uses(?: of (?:it|${THIS}))?`;

const complete = list => list.map(([text, read]) => [new RegExp(`^${text}\\.$`), read]);
/** [sentence, match => {times, rest}]. Every expression has the complete sentence. */
const RULES = complete([
	// "Once you use this feature, you can't use it again until you finish a long rest."
	[`(?:(?:once|after|when) you ${DO}, )?${AGAIN}${PAY}`, m => ({times: "once", rest: m[1] || m[2]})],
	// "You can use this feature twice, and you regain all expended uses when you finish a long rest."
	[`(?:you can use ${THIS} only once per turn, )?you can ${DO} ${TIMES}, and you ${ALL_BACK} when you finish ${REST}`, m => ({times: m[1], rest: m[2]})],
	[`you have (one|two|three|four) uses? of ${THIS}, and you ${ALL_BACK} when you finish ${REST}`, m => ({times: `${m[1]} times`, rest: m[2]})],
	// The number and the rest in two sentences.
	[`you can (?:(?:use|take) ${THIS}|do so) ${TIMES}(?:, but you can (?:do so|use it) no more than once (?:per|on a) (?:turn|roll))?`, m => ({times: m[1]})],
	[`you ${ALL_BACK} when you finish ${REST}`, m => ({rest: m[1]})],
	[`when(?:ever)? you finish ${REST}, you ${ALL_BACK}`, m => ({rest: m[1]})],
	["you regain one expended use when you finish a short rest, and you regain all expended uses when you finish a long rest", () => ({rest: "one"})],
]);

/** A later feature that gives the uses of another one back sooner: match => {name, recharge}. */
const SOONER = complete([
	["you (?:now )?regain all(?: of)?(?: your)? expended uses of (?:your )?([^,.]{2,60}?)(?: feature)? when you finish (?:a short or long rest|a short rest)", m => ({name: m[1], recharge: "short"})],
	["you (?:now )?regain one expended use of (?:your )?([^,.]{2,60}?)(?: feature)? when you finish a short rest", m => ({name: m[1], recharge: "short1"})],
	["when you finish a short rest, you regain one expended use of (?:your )?([^,.]{2,60}?)(?: feature)?", m => ({name: m[1], recharge: "short1"})],
]);

/** Another way to get a use back, which the player marks by hand. It changes neither the number nor the rest. */
const EXTRA = /^(?:you (?:can )?(?:also )?restore (?:your|a|one) use\b|you can also regain uses by expending\b|(?:when|whenever|if) you roll initiative\b[^.]*\bregain\b|you (?:can )?regain one expended use when you use\b)/;
/** A sentence about something else with the words of a limit. */
const DURATION = /\buntil you use (?:this feature|it) again\b/g;
/** A sentence that limits the uses in a form that no rule reads. */
const LIMIT = [
	/\bexpended uses?\b/,
	/\bnumber of (?:times|uses)\b/,
	/\bcast\b.*\b(?:once|twice)\b/,
	/^(?=.*\bagain\b)(?=.*\b(?:rests?|days?|dawn|week)\b)/,
	/\b(?:once|twice|times|uses?)\b.*\b(?:between|before|per|until|after|every|each)\b.*\b(?:rests?|days?|dawn|dusk|week)\b/,
	/\bregain\b.*\b(?:ability|uses?)\b/,
];
/** Another number of uses. */
const NUMBER = /\btwice\b(?! (?:your|the|as|its|that|their)\b)|\b(?:two|three|four|five|six|\d+) (?:uses|times)\b(?! (?:your|the|as|its|that|their)\b)|\b(?:additional|extra|more|another) (?:uses?|times?)\b/;
/** A sentence that names another feature changes its counter when it has another number or a rest. */
const CHANGE = [NUMBER, /\b(?:uses?|again)\b.*\b(?:finish|between|before|after|per|each) (?:an? |your |the )?(?:short|long|rests?)\b/];
/** What a use costs: "expend a use of your Wild Shape". A sentence about the moment, "when you expend a die", is no cost. */
const COST = /\b(?:expend|spend)(?:ing)?\b.*\b(?:uses?|points?|dice|die|slots?|charges?)\b/;
const NO_COST = /\bwithout (?:expending|spending)\b.*|,? (?:unless|or) (?:until )?(?:you )?(?:expend|spend)\b.*|^(?:when|whenever|each time|if|after|once|immediately after) you (?:expend|spend)\b[^,]*/g;

const SKIPPED = new Set(["table", "image", "gallery", "inset", "insetReadaloud", "quote", "statblock", "statblockInline"]);
const MAX_DEPTH = 8;
const MAX_PARTS = 60;
const MAX_SENTENCE = 600;

/** Names of blocks that are no benefit of their own. Their texts are about the complete feature. */
export const PLAIN_PART = /^(?:number of uses|uses?|using .+|activation|duration)$/i;

/** The texts of a feature: its own, and those of each named block inside it, as {name, texts}. */
function partsOf (entries) {
	const parts = [{name: null, texts: []}];
	const walk = (node, part, depth) => {
		if (typeof node === "string") return void part.texts.push(node);
		if (!node || typeof node !== "object" || depth > MAX_DEPTH) return;
		if (Array.isArray(node)) return node.forEach(child => walk(child, part, depth + 1));
		if (SKIPPED.has(node.type) || parts.length >= MAX_PARTS) return;
		if (typeof node.name === "string" && node.name) {
			const name = stripTags(node.name).replace(/[.:]\s*$/, "").trim().slice(0, 60);
			parts.push(part = {name: PLAIN_PART.test(name) ? null : name, texts: []});
		}
		walk(node.entries ?? node.items ?? node.entry, part, depth + 1);
	};
	walk(entries, parts[0], 0);
	return parts;
}

function firstMatch (rules, line) {
	for (const [expr, read] of rules) {
		const m = expr.exec(line);
		if (m) return read(m);
	}
	return null;
}

/** What one part says: null when it has no limit, false when it has one that is not clear, or {times, rest}. */
function readPart (lines) {
	const out = {};
	let cost = false;
	for (const line of lines) {
		if (EXTRA.test(line)) continue;
		const found = firstMatch(RULES, line);
		if (!found) {
			const text = line.replace(DURATION, "");
			if (NUMBER.test(text) || LIMIT.some(rx => rx.test(text))) return false;
			cost ||= COST.test(line.replace(NO_COST, ""));
			continue;
		}
		for (const [key, value] of Object.entries(found)) {
			if (out[key]) return false;
			out[key] = value;
		}
	}
	if (!out.times && !out.rest) return null;
	return out.times && out.rest && !cost ? out : false;
}

/** "a number of times equal to your charisma modifier (minimum of once)" as {ability: "cha", min: 1}. */
function numberIn (times) {
	if (/proficiency bonus/.test(times)) return {pb: true};
	const m = /your ([a-z]+) modifier(.*)/.exec(times);
	if (m) return {ability: m[1].slice(0, 3), min: m[2] ? 1 : 0};
	return {count: {once: 1, twice: 2}[times] || numberOf(times.split(" ")[0])};
}

const SPELL = /\{@spell ([^|}]{1,80})/g;
const cache = new WeakMap();
/**
 * What the text of a feature says about uses. `own` is null without a limit, false with one that is not clear, or
 * {count} or {pb} or {ability, min} with `recharge` like the counters, and `part` when the limit is only for the block
 * with this name. `sooner` and `changes` are about other features,
 * and `spells` has the names of the spells in the text.
 */
export function readUses (entries) {
	if (!Array.isArray(entries)) return {own: null, sooner: [], changes: [], spells: new Set()};
	let hit = cache.get(entries);
	if (hit) return hit;
	const texts = partsOf(entries);
	const lines = texts.map(part => part.texts.flatMap(sentences).map(s => lc(s.slice(0, MAX_SENTENCE)).replace(/’/g, "'").replace(/\s+/g, " ")));
	const sooner = [];
	const changes = [];
	const others = lines.map(part => part.filter(line => {
		const found = firstMatch(SOONER, line);
		if (found) sooner.push(found);
		else if (!EXTRA.test(line) && CHANGE.some(rx => rx.test(line))) changes.push(line);
		return !found;
	}));
	const limited = others.map((part, i) => ({name: texts[i].name, found: readPart(part)})).filter(p => p.found !== null);
	const [{name: part, found} = {}] = limited;
	const own = !limited.length ? null : limited.length === 1 && found ? {...numberIn(found.times), recharge: found.rest === "one" ? "short1" : /short/.test(found.rest) ? "short" : "long", ...(part ? {part} : {})} : false;
	hit = {own, sooner, changes, spells: new Set(texts.flatMap(p => p.texts).flatMap(t => [...t.matchAll(SPELL)].map(m => lc(m[1]))))};
	cache.set(entries, hit);
	return hit;
}

/**
 * The uses of class features from their texts, as a Map from the feature to {count} or {pb} or {ability, min}, with
 * `recharge`, `spells` and maybe `part`. `features` are {name, classKey, entries} in the order in which the character gets them.
 */
export function textUses (features) {
	const out = new Map();
	const byClass = new Map();
	for (const f of features) byClass.set(f.classKey, [...(byClass.get(f.classKey) || []), {f, name: lc(f.name), text: readUses(f.entries)}]);
	for (const all of byClass.values()) {
		for (const {f, name, text} of all) {
			if (!text.own) continue;
			// The same name again at a higher level: the last text counts.
			const names = [name, ...(text.own.part ? [lc(text.own.part)] : [])];
			const last = all.filter(o => o.name === name && o.text.own !== null).at(-1).text;
			if (!last.own || all.some(o => o.name !== name && o.text.changes.some(line => names.some(n => line.includes(n))))) continue;
			const sooner = all.flatMap(o => o.text.sooner).filter(s => names.includes(s.name)).map(s => s.recharge);
			const recharge = [last.own.recharge, ...sooner].includes("short") ? "short" : sooner[0] || last.own.recharge;
			out.set(f, {...last.own, recharge, spells: last.spells});
		}
	}
	return out;
}
