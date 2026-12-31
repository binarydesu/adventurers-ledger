// How often a character can use a feature, when only the text of the feature says it. This module reads a small set of
// fixed sentences, like text-grants.js. A feature gets nothing when another sentence of its text also limits the uses:
// no counter is better than a wrong one. A use can also cost something, such as a Focus Point. The limit counts all the same.
import {blocksOf, READING} from "./feature-text.js";
import {PICKS_SOME} from "./pick-words.js";
import {numberOf} from "./number-words.js";
import {lc} from "../util.js";

const REST = "(a short or long rest|a long or short rest|a short rest or a long rest|a long rest or short rest|a long rest|a rest)";
const PER_REST = "(?:per|each|every) (short or long rest|long or short rest|long rest)";
const THING = "(?:feature|feat|exploit|ability|trait|benefit|power|energy|boon|action|bonus action|reaction|magic action)";
const THIS = `(?:this ${THING}|the feature|the chosen benefit|these benefits)`;
const USE_IT = `(?:use|take|do) (?:it|so|${THIS})`;
const USE_AGAIN = `(?:you can ${USE_IT}|using (?:it|${THIS})) again`;
/** Some limits also end at the start of a fight, which the player marks by hand. */
const OR_FIGHT = "(?:roll initiative(?: at the start of combat)? or (?:until you )?)?";
const AGAIN = `(?:you can't ${USE_IT} again until you ${OR_FIGHT}(?:finish|take|start) ${REST}|`
	+ `you must (?:finish|take) ${REST} before ${USE_AGAIN})`;
/** One use, and the text then lets the player pay for more: "unless you expend a spell slot to use it again". */
const PAY = "(?:, at which point [^.]{1,80}| or (?:until )?you cast an? [^.]{1,80}"
	+ "|,? though you can still cast it [^.]{1,80}|,? unless you (?:expend|spend|destroy) [^.]{1,120}|,? or (?:until you )?expend a spell slot[^.]{0,60}"
	+ "|, and you know the [^,.]{3,40} until you start [a-z ]{5,20}rest)?";
const MODIFIER = "(?:strength|dexterity|constitution|intelligence|wisdom|charisma) modifier(?:,? \\((?:a )?minimum of (?:once|one|1)\\))?";
const BONUS = `(?:proficiency bonus|${MODIFIER})`;
const TIMES = `(once|twice|(?:two|three|four|five|six|\\d) times|a (?:total )?number of times equal to your ${BONUS})`;
/** What the player does. A word for one of several things, or a number, says that the limit is not for the whole feature. */
const DO = "(?:(?!\\b(?:either|one of|each|times|once|twice|level|cast an?|cast one|cast any)\\b)[^,.:;]){1,80}?";
const ALL_EXPENDED = `(?:(?:(?:all|any)(?: of)? )?(?:your )?expended uses|all uses)(?: of (?:it|${THIS}))?`;
const ALL_BACK = `(?:regain|recover) ${ALL_EXPENDED}`;
const AT_REST = `(?:when you finish|upon finishing|after finishing|after) ${REST}`;
/** Words behind the number that do not change it. */
const NOT_ALWAYS = "(?:, but (?:you can (?:do so|use it) no more than once (?:per|on a) (?:turn|roll)|a use is expended only if [^,.]{1,40}))?";
const PER_TURN = "(?: but only once per turn| \\(but no more than once per turn\\))?";

/** An event of the feature itself, such as "once this feature turns a failure into a success". */
const ONCE_IT = "(?:once|after) (?:this (?:feature|trait)|the saving throw)(?:(?!\\b(?:either|one of|each|creature|target)\\b)[^,.:;]){1,60}";
/** Another way to be ready again, which the player marks by hand. */
const OR_ELSE = "(?: or (?:destroy|expend|spend) [^.]{1,120})?";

/** The spell that the text has named before. */
const ONE_SPELL = "(?:it|the spell|that spell|this spell)";
const THIS_WAY = "(?:in )?(?:this|that) way";

/** "Your ancestor gives you a special trait:" says that a creature has one of the blocks below. */
const GIVES_ONE = /\b(?:an?|one) (?:[a-z]+ ){0,3}(?:trait|benefit|ability|power|feature):$/i;

const complete = list => list.map(([text, read]) => [new RegExp(`^${text}\\.$`), read]);
/** [sentence, match => {times, rest}]. Every expression has the complete sentence. */
const RULES = complete([
	// "You can cast it once without a spell slot, and you regain the ability to cast it in this way when you finish a long rest."
	[
		`(?:in addition, )?you can (?:also )?cast ${ONE_SPELL} (?:once )?without [^.;]{0,60}\\bspell slots?\\b[^.;]{0,60}?,? (?:and|but) `
		+ `you (?:must (?:finish|take) ${REST} before you can cast it ${THIS_WAY} again|`
		+ `regain the ability to (?:do so|cast it ${THIS_WAY}) when you finish ${REST})`,
		m => ({times: "once", rest: m[1] || m[2], isCast: true}),
	],
	[
		`once you cast ${ONE_SPELL} with ${THIS}, you can't do so in this way again until you finish ${REST}`,
		m => ({times: "once", rest: m[1], isCast: true}),
	],
	// "Once you cast a spell in this way, you can't do so again until you finish a long rest." The player picks the spell.
	[
		`once you cast a spell (?:${THIS_WAY}|(?:with|using) ${THIS}), you can't do so again until you (?:finish|complete) ${REST}`,
		m => ({times: "once", rest: m[1], isCast: true}),
	],
	// The sentence is about two spells, and each of them has one use.
	[
		`once you cast either (?:spell|of (?:these|the) spells) with ${THIS}, you can't cast that spell with it again until you finish ${REST}`,
		m => ({times: "twice", rest: m[1], isCast: true}),
	],
	// "Once you use this feature, you can't use it again until you finish a long rest."
	[
		`(?:(?:once|after|when) you(?:'ve)? ${DO}, |once you(?:'ve| have) reached th(?:is|at) limit, )?${AGAIN}${PAY}`,
		m => ({times: "once", rest: m[1] || m[2]}),
	],
	[`${ONCE_IT}, ${AGAIN}${PAY}`, m => ({times: "once", rest: m[1] || m[2]})],
	// "Once you create the ward, you can't create it again until you finish a long rest."
	[
		"(?:once|after|when) you ([a-z]+) (?:this|the|your) (?:(?!\\b(?:twice|times)\\b)[a-z' ]){2,40}, "
		+ `you can't \\1(?: it)? again until you (?:finish|take) ${REST}${PAY}`,
		m => ({times: "once", rest: m[2]}),
	],
	[`(?:once|after) you ${DO}, you must [^,.:;]{1,60} or (?:finish|take) ${REST} before ${USE_AGAIN}`, m => ({times: "once", rest: m[1]})],
	[`after using ${THIS}, you must (?:finish|take) ${REST} before (?:doing so|using it),? again`, m => ({times: "once", rest: m[1]})],
	[`to use ${THIS} again, you must (?:finish|take) ${REST}${OR_ELSE}`, m => ({times: "once", rest: m[1]})],
	// "If the attack hits, it deals its normal damage, and you can't use this trait again until you finish a long rest."
	[`if the attack hits, [^.]{1,240},? and ${AGAIN}`, m => ({times: "once", rest: m[1] || m[2]})],
	// "You can use this feature twice, and you regain all expended uses when you finish a long rest."
	[`(?:you can use ${THIS} only once per turn, )?you can ${DO} ${TIMES}${PER_TURN},? and (?:you )?${ALL_BACK} ${AT_REST}`, m => ({times: m[1], rest: m[2]})],
	[
		`you can ${DO} ${TIMES}, regaining ${ALL_EXPENDED} ${AT_REST}(?:, and you can use it no more than once per turn)?`,
		m => ({times: m[1], rest: m[2]}),
	],
	[`you can ${DO} once, and you regain the ability to do so when you finish ${REST}`, m => ({times: "once", rest: m[1]})],
	// "This benefit can be used twice, and all expended uses are restored when you finish a long rest."
	[`(?:this|the) [a-z]+ can be used ${TIMES}, and all expended uses are restored ${AT_REST}`, m => ({times: m[1], rest: m[2]})],
	// "After you cast either spell in this way, you can't use this feature again until you finish a long rest."
	[
		`(?:once|after) you cast (?:either|any|one) [^,.:;]{1,60}, you can't use ${THIS} again until you (?:finish|take) ${REST}`,
		m => ({times: "once", rest: m[1]}),
	],
	[`once this magic is triggered, no creature can benefit from it until you finish ${REST}`, m => ({times: "once", rest: m[1]})],
	// "Once you capture a shadow with this feature, you can't capture another one with it until you finish a long rest."
	[
		`once you ([a-z]+) [^,.:;]{1,60} with ${THIS}, you can't \\1 another(?: one)? with it until you (?:finish|take) ${REST}`,
		m => ({times: "once", rest: m[2]}),
	],
	// "You can use this trait a number of times per long rest equal to your proficiency bonus."
	[`you can (?:use ${THIS}|do so) a (number of times) ${PER_REST} (equal to your ${BONUS})`, m => ({times: `${m[1]} ${m[3]}`, rest: m[2]})],
	[`you can (?:use ${THIS}|do so) ${TIMES} ${PER_REST}`, m => ({times: m[1], rest: m[2]})],
	[`you have (one|two|three|four) uses? of ${THIS}, and you ${ALL_BACK} when you finish ${REST}`, m => ({times: `${m[1]} times`, rest: m[2]})],
	// The number and the rest in two sentences.
	[`you can (?:use|take) ${THIS} ${DO}, and you can do so ${TIMES}`, m => ({times: m[1]})],
	[
		`you can (?:(?:use|take) ${THIS}|do so) ${TIMES}${NOT_ALWAYS}`,
		m => ({times: m[1]}),
	],
	[`you ${ALL_BACK} when you finish ${REST}`, m => ({rest: m[1]})],
	[`when(?:ever)? you finish ${REST}, you ${ALL_BACK}`, m => ({rest: m[1]})],
	["you regain one expended use when you finish a short rest, and you regain all expended uses when you finish a long rest", () => ({rest: "one"})],
]);

/** "1 + your warlock level", "twice your proficiency bonus" */
const AMOUNT = "((?:(?:one|1) (?:\\+|plus) |twice )?your [a-z' -]{3,40}(?: \\(?(?:a )?minimum of (?:one|1)(?: die)?\\)?)?)";
const DICE = "(?:d\\d+s?|dice)";
const OF_POOL = "(?: that you (?:can )?(?:spend|expend|use) to [^.]{1,80}| to fuel [^.]{1,80}|, (?:and they|which) [^.]{1,120})?";
const POOL_DICE = `(?:of )?(?:your |the )?(?:expended|spent) (?:([a-z' ]{3,30}) )?dice`;
/** The sentences about a pool of dice, in the same form. A pool needs its number and its rest from these. */
const POOL_RULES = complete([
	[`you have a pool of ([a-z]+|\\d+) ${DICE}${OF_POOL}`, m => (numberOf(m[1]) ? {times: {count: numberOf(m[1])}} : null)],
	[`you have a pool of ${DICE}${OF_POOL}`, () => ({})],
	[`(?:the number of dice in (?:the|this|your) pool|this pool has a number of ${DICE}) (?:equals|equal to|is equal to) ${AMOUNT}`, m => amountOf(m[1])],
	[`you have (?:a pool of [a-z ]{3,40} represented by )?a number of (?:these )?${DICE} equal to ${AMOUNT}${OF_POOL}`, m => amountOf(m[1])],
	[
		"the pool's maximum number of dice increases by one when you reach [a-z' -]{3,30} levels ((?:\\d+ \\(\\d+ dice\\)(?:, and |, | and )?){1,6})",
		m => ({steps: [...m[1].matchAll(/(\d+) \((\d+) dice\)/g)].map(([, level, count]) => [Number(level), Number(count)])}),
	],
	[`(?:your pool|the pool|you) regains? all ${POOL_DICE} when you finish ${REST}`, m => ({rest: m[2], label: m[1]})],
	["(?:in addition, )?as a bonus action, you can regain one expended [a-z' ]{3,30} die, but you can't do so again until you finish [a-z ]{5,30}", () => ({})],
]);

/** "1 + your warlock level" as {times: {plus: 1, factor: 1, levelOf: "warlock"}}, or null. */
function amountOf (text) {
	const [, before = "", of, minimum] = /^(?:(one|1|twice) (?:\+ |plus )?)?your ([a-z' -]+?)( \(?(?:a )?minimum .*)?$/.exec(text) || [];
	if (!of) return null;
	const [, ability] = /^(strength|dexterity|constitution|intelligence|wisdom|charisma) modifier$/.exec(of) || [];
	const [, levelOf] = /^(?:([a-z' -]+) )?level$/.exec(of) || [];
	const isPb = of === "proficiency bonus";
	if (!ability && !isPb && !/^(?:[a-z' -]+ )?level$/.test(of)) return null;
	const what = isPb ? {pb: true} : ability ? {ability: ability.slice(0, 3)} : {levelOf: levelOf || "character"};
	return {times: {...what, plus: /one|1/.test(before) ? 1 : 0, factor: before === "twice" ? 2 : 1, min: minimum ? 1 : 0}};
}

/**
 * "Whenever you finish a long rest, you can cook a number of treats equal to your proficiency bonus." The things that a
 * feature makes are a stock with a number, when the feature has no other limit.
 */
const WITH_TOOLS = "(?:(?:use|with) [^,.:;]{3,60} to |spend (?:one|1) hour to )?";
const MAKES = `you (?:can|may) ${WITH_TOOLS}(?:cook|create|craft|make|brew|produce|prepare|bake) (?:up to )?a (number of) `
	+ `(?!spells\\b|attacks\\b|additional\\b)(?:[a-z'-]+ ){1,6}(equal to your ${BONUS})(?:,? (?:if|provided|using|each|which|and they) [^.]{1,160})?`;
const STOCK = complete([
	[
		`(?:with (?:one|1) hour of work or )?(?:when(?:ever)?|each time) you finish ${REST}, ${MAKES}`,
		m => ({times: `${m[2]} times ${m[3]}`, rest: m[1]}),
	],
	[`at the end of (?:each|every|a) (long rest|short or long rest), ${MAKES}`, m => ({times: `${m[2]} times ${m[3]}`, rest: `a ${m[1]}`})],
	// Without a rest, the player counts them back after the work.
	[`with (?:one|1) hour of work[^,.;:]{0,120}, ${MAKES}`, m => ({times: `${m[1]} times ${m[2]}`, rest: "work"})],
]);

/** "You can invoke each rune you know from your Rune Carver feature twice, rather than once": all options with this last word. */
const EACH_KNOWN = new RegExp("^you can [a-z]+ each ([a-z]+) you know (?:from your [^,.]{2,60} feature )?(twice|(?:two|three) times)"
	+ `(?:,? rather than once)?[,.] ?(?:and you ${ALL_BACK} ${AT_REST}\\.)?$`);

/** The name of another feature. */
const OTHER = "(?:your )?([^,.]{2,60}?)(?: feature)?";
/** A later feature that gives the uses of another one back sooner: match => {name, recharge}. */
const SOONER = complete([
	[
		`you (?:now )?regain all(?: of)?(?: your)? expended uses of ${OTHER} when you finish (?:a short or long rest|a short rest)`,
		m => ({name: m[1], recharge: "short"}),
	],
	[`you (?:also )?(?:now )?regain (?:your|the) use of ${OTHER} when(?:ever)? you finish a short or long rest`, m => ({name: m[1], recharge: "short"})],
	[`you (?:now )?regain one expended use of ${OTHER} when you finish a short rest`, m => ({name: m[1], recharge: "short1"})],
	[`when you finish a short rest, you regain one expended use of ${OTHER}`, m => ({name: m[1], recharge: "short1"})],
]);

/** Another way to get a use back, which the player marks by hand. It changes neither the number nor the rest. */
const EXTRA = /^(?:you can (?:also )?expend [^.]{1,80} to restore (?:your|a|one) use\b|(?:you|any time before you) (?:then )?regain the use of this feature\b|you (?:can )?(?:also )?restore (?:your|a|one) use\b|you can also regain (?:uses by expending|(?:the )?use of this feature when)\b|(?:when|whenever|if) you roll initiative\b[^.]*\bregain\b|you (?:can )?regain one expended use when you use\b)/;
/** A limit for one target: "a creature can't receive this benefit again until after a long rest". The feature has no limit by it. */
const FOR_TARGET = /^(?:once|if|after|when) (?:an?|the|that) (?:creature|target)\b[^.]*(?:\bthat (?:creature|target) can't\b|\b(?:on|against) (?:it|that (?:creature|target)) again\b)/;
/** Words before a limit that change nothing. */
const LEAD = /^(?:regardless of [^,.]{1,60}, |[^;.]{1,200}; (?=you can use ))/;
/** A sentence about something else with the words of a limit. */
const DURATION = /\buntil you use (?:this feature|it) again\b|\blasts? until you (?:finish|take) (?:a|your next) (?:short or long|short|long) rest\b/g;
/** A sentence that limits the uses in a form that no rule reads. */
const LIMIT = [
	/\bexpended uses?\b/,
	/\bnumber of (?:times|uses)\b/,
	/\bcast\b.*\b(?:once|twice(?! the\b))\b/,
	/^(?=.*\bagain\b)(?=.*\b(?:rests?|days?|dawn|week)\b)/,
	/\b(?:once|twice|times|uses?)\b.*\b(?:between|before|per|until|after|every|each)\b.*\b(?:rests?|days?|dawn|dusk|week)\b/,
	/\bregain\b.*\b(?:ability|uses?)\b/,
];
/** Another number of uses. */
const NUMBER = /(?<!\broll\b[^.]{0,80})(?:\btwice\b(?! (?:your|the|as|its|that|their)\b)|\b(?:two|three|four|five|six|\d+) (?:uses|times)\b(?! (?:your|the|as|its|that|their)\b)|\b(?:additional|extra|more|another) (?:uses?|times?)\b)/;
/** A sentence that names another feature changes its counter when it has another number or a rest. */
const CHANGE = [NUMBER, /\b(?:uses?|again)\b.*\b(?:finish|between|before|after|per|each) (?:an? |your |the )?(?:short|long|rests?)\b/];
/** A pool that grows in words that no rule reads: its number is not known. */
const POOL_GROWS = /\blevel \(\d+(?:d\d+| dice)\)|\b(?:pool|number of dice)\b[^.]{0,80}\b(?:increases?|grows?)\b|\bto add a die\b/;

function firstMatch (rules, line) {
	for (const [expr, read] of rules) {
		const m = expr.exec(line);
		if (m) return read(m);
	}
	return null;
}

/**
 * What one part says: null when it has no limit, false when it has one that is not clear, or {times, rest}. A limit for
 * "this feat" has `isWhole`: it counts for the complete feat, also when it stands in the last named block.
 */
function readPart (lines) {
	const out = {};
	let isWhole = false;
	let stock = null;
	const isPool = lines.some(line => firstMatch(POOL_RULES, line)?.times);
	const rules = isPool ? POOL_RULES : RULES;
	for (const line of lines.map(text => text.replace(LEAD, "").replace(/:$/, "."))) {
		if (EXTRA.test(line) || FOR_TARGET.test(line)) continue;
		const made = firstMatch(STOCK, line);
		if (made) {
			stock ||= made;
			continue;
		}
		const found = firstMatch(rules, line);
		if (!found) {
			const text = line.replace(DURATION, "");
			if ((isPool && POOL_GROWS.test(text)) || NUMBER.test(text) || LIMIT.some(rx => rx.test(text))) return false;
			continue;
		}
		isWhole ||= /\bthis feat\b/.test(line);
		for (const [key, value] of Object.entries(found).filter(([, value]) => value)) {
			if (out[key]) return false;
			out[key] = value;
		}
	}
	if (!out.times && !out.rest) return stock;
	return out.times && out.rest ? {...out, isWhole} : false;
}

/** "a number of times equal to your charisma modifier (minimum of once)" as {ability: "cha", min: 1}. A pool has its numbers. */
function numberIn (times) {
	if (typeof times === "object") return times;
	if (/proficiency bonus/.test(times)) return {pb: true};
	const m = /your ([a-z]+) modifier(.*)/.exec(times);
	if (m) return {ability: m[1].slice(0, 3), min: m[2] ? 1 : 0};
	return {count: {once: 1, twice: 2}[times] || numberOf(times.split(" ")[0])};
}

/** When the uses come back, as in the counters. `rest` is a text of REST, or "one" for one use on a short rest. */
function rechargeOf (rest) {
	if (rest === "one") return "short1";
	if (rest === "work") return "none";
	return /short|^a rest$/.test(rest) ? "short" : "long";
}

/** The limit of a feature from its parts, as `own` of `readUses`. Two parts with a limit are clear only when each has a name. */
function ownUses (parts) {
	const limited = parts.map(({name, lines}) => ({name, found: readPart(lines)})).filter(p => p.found !== null);
	if (!limited.length) return null;
	const uses = limited.map(({name: part, found}) => found && {
		...numberIn(found.times),
		recharge: rechargeOf(found.rest),
		...(found.steps ? {steps: found.steps} : {}),
		...(found.isCast ? {isCast: true} : {}),
		...(found.label ? {label: `${found.label} dice`} : {}),
		...(part && !found.isWhole ? {part} : {}),
	});
	if (limited.length === 1) return uses[0];
	// The player can have only some of several blocks: "You gain one of the following benefits of your choice."
	const isChoice = parts.some(({name, lines}) => !name && lines.some(line => PICKS_SOME.test(line) || GIVES_ONE.test(line)));
	const names = uses.map(one => one && one.part);
	return !isChoice && names.every(Boolean) && new Set(names).size === names.length ? {parts: uses} : false;
}

const SPELL = /\{@spell ([^|}]{1,80})/g;
const cache = new WeakMap();
/**
 * What the text of a feature says about uses. `own` is null without a limit, false with one that is not clear, or
 * {count} or {pb} or {ability, min} with `recharge` like the counters, and `part` when the limit is only for the block
 * with this name. `sooner`, `changes` and `each` are about other features, and `spells` has the names of the spells in the text.
 */
function readUses (entries) {
	if (!Array.isArray(entries)) return {own: null, sooner: [], changes: [], each: [], spells: new Set()};
	let hit = cache.get(entries);
	if (hit) return hit;
	const sooner = [];
	const changes = [];
	const each = [];
	const parts = blocksOf(null, entries, READING.uses);
	const isAboutThis = line => {
		const found = firstMatch(SOONER, line);
		const [, word, times] = EACH_KNOWN.exec(line) || [];
		if (word) each.push({word, ...numberIn(times)});
		else if (found) sooner.push(found);
		else if (!EXTRA.test(line) && CHANGE.some(rx => rx.test(line))) changes.push(line);
		return !found && !word;
	};
	const uses = ownUses(parts.map(({name, lines}) => ({name, lines: lines.filter(isAboutThis)})));
	const spells = new Set(parts.flatMap(part => part.raw).flatMap(text => [...text.matchAll(SPELL)].map(m => lc(m[1]))));
	// With more spells than uses, or with one that the player picks, the text does not say which spell has the free use.
	const own = uses?.isCast && spells.size !== uses.count ? false : uses;
	hit = {own, sooner, changes, each, spells};
	cache.set(entries, hit);
	return hit;
}

/** Whether a line of the feature `owner` names another feature. "Metallic Breath Weapon" does not name "Breath Weapon". */
const isAbout = (line, name, owner) => (owner.includes(name) ? line.replaceAll(owner, "") : line).includes(name);

/** The recharge of the uses `one` of the feature `name`. Another feature of the class can give them back sooner. */
function soonestRest ({part, recharge}, name, all) {
	const sooner = all.flatMap(o => o.text.sooner).filter(s => s.name === name || (part && s.name === lc(part))).map(s => s.recharge);
	return [recharge, ...sooner].includes("short") ? "short" : sooner[0] || recharge;
}

/** Gives each option of a kind, such as every "… Rune", the number of uses that another feature names for all of them. */
function countEach (uses, byClass) {
	for (const {word, count} of [...byClass.values()].flat().flatMap(({text}) => text.each)) {
		for (const [f, one] of uses) {
			if (f.origin === "optionalfeature" && lc(f.name).endsWith(` ${word}`) && one.count < count) uses.set(f, {...one, count});
		}
	}
}

/**
 * The uses of features from their texts, as a Map from the feature to {count} or {pb} or {ability, min}, with
 * `recharge`, `spells` and maybe `part`. A pool of dice also has `plus` and `factor` for the number, `levelOf` (the name
 * of a class, or "character") in the place of `pb`, or `steps` with [level, count], and `label` when its dice have a name. A feature with uses of their own in
 * several named blocks has `parts`, with one of these objects for each. `isChanged` says that another feature changes the uses in a way that no rule
 * reads. `features` are {name, origin, classKey, entries} in the order in which the character gets them.
 */
export function textUses (features) {
	const out = new Map();
	const byClass = new Map();
	for (const f of features) {
		if (!byClass.has(f.classKey)) byClass.set(f.classKey, []);
		byClass.get(f.classKey).push({f, name: lc(f.name), text: readUses(f.entries)});
	}
	for (const all of byClass.values()) {
		for (const {f, name, text} of all) {
			if (!text.own) continue;
			// The same name again at a higher level: the last text counts.
			const last = all.filter(o => o.name === name && o.f.origin === f.origin && o.text.own !== null).at(-1).text;
			if (!last.own) continue;
			const parts = last.own.parts || [last.own];
			const names = [name, ...parts.map(({part}) => lc(part)).filter(Boolean)];
			const isChanged = all.some(o => o.name !== name && o.text.changes.some(line => names.some(n => isAbout(line, n, o.name))));
			const withRest = parts.map(one => ({...one, recharge: soonestRest(one, name, all)}));
			out.set(f, {...(last.own.parts ? {parts: withRest} : withRest[0]), spells: last.spells, isChanged});
		}
	}
	countEach(out, byClass);
	return out;
}
