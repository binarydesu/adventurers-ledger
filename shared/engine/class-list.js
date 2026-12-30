// The classes of a character and the level of each one. The ids of many Answers name the level of the character, such as
// "L5:asi". If a level in the middle goes, the later levels move down, and their Answers move with them.
import {ownsClassDecision, setLevel} from "./decisions.js";
import {evaluate} from "./evaluate.js";
import {tidyPlan} from "./plan.js";
import {slug} from "../util.js";

const MAX_LEVEL = 20;
/** Where an id has the level of the character: "L5:asi", "feat:L5:asi:ability", and the Pool of a feat "opt:feat|l5-asi:gifts". */
const LEVEL_IN_ID = [/^((?:feat:)*L)(\d+)(:[^]*)$/, /^(opt:feat\|(?:feat-)*l)(\d+)(-[^]*)$/];

const run = (char, idx, opts) => evaluate(char, idx, opts?.sourcePolicy ? {sourcePolicy: opts.sourcePolicy} : undefined);
const countOf = (levels, key) => levels.filter(l => l.class === key).length;

/** The entries of `choices` or `pools` with the new levels in their ids. `levelNow(level)` gives null for a level that is gone. */
function withLevels (store, levelNow) {
	const moved = Object.entries(store || {}).map(([id, value]) => {
		const [, start, level, end] = LEVEL_IN_ID.map(re => re.exec(id)).find(Boolean) || [];
		if (!level) return [id, value];
		const now = levelNow(Number(level));
		return now === null ? null : [`${start}${now}${end}`, value];
	});
	return Object.fromEntries(moved.filter(Boolean));
}

/** The character, or its plan, without some levels. `gone` has their numbers, from 1. */
function withoutLevels (build, gone) {
	const levelNow = level => (gone.has(level) ? null : level - [...gone].filter(g => g < level).length);
	return {
		...build,
		levels: build.levels.filter((_, i) => !gone.has(i + 1)),
		choices: withLevels(build.choices, levelNow),
		pools: withLevels(build.pools, levelNow),
	};
}

/** The same for a character with its plan, which counts the levels from the start of the character. */
function dropLevels (char, gone) {
	const next = withoutLevels(char, gone);
	return tidyPlan(next.plan ? {...next, plan: withoutLevels(next.plan, gone)} : next);
}

/** The document without Answers of levels that the character does not have. Another class could take them by accident. */
function withoutLostAnswers (char) {
	const levelNow = level => (level > char.levels.length ? null : level);
	return {...char, choices: withLevels(char.choices, levelNow), pools: withLevels(char.pools, levelNow)};
}

/** Adds a class with one level. Throws a RangeError for an unknown class, one that the character has, and above level 20. */
export function addClass (char, idx, key, opts) {
	if (!idx.classes.has(key)) throw new RangeError(`Unknown class: ${String(key)}`);
	if (countOf(char.levels, key)) throw new RangeError(`The character has this class: ${key}`);
	if (char.levels.length >= MAX_LEVEL) throw new RangeError("The character has all levels");
	const own = withoutLostAnswers(structuredClone(char));
	const next = tidyPlan({...own, levels: [...own.levels, {class: key, hp: null}]});
	return {char: next, result: run(next, idx, opts)};
}

/**
 * Sets the level of one class. New levels come at the end with the fixed hit points, so no Answer moves. A lower level
 * takes the last levels of this class away. Throws a RangeError for a class that the character does not have, for a level
 * below 1 and for more than 20 levels in total. Returns `{char, result}` like `answer`.
 */
export function setClassLevel (char, idx, key, level, opts) {
	const has = countOf(char.levels, key);
	if (!has) throw new RangeError(`Not a class of this character: ${String(key)}`);
	if (has === char.levels.length) return setLevel(char, idx, level, opts);
	if (!Number.isInteger(level) || level < 1 || char.levels.length - has + level > MAX_LEVEL) throw new RangeError(`Not a level: ${String(level)}`);
	const own = structuredClone(char);
	let next = own;
	if (level > has) {
		const more = Array.from({length: level - has}, () => ({class: key, hp: null}));
		next = tidyPlan({...withoutLostAnswers(own), levels: [...own.levels, ...more]});
	} else if (level < has) {
		const places = own.levels.flatMap((l, i) => (l.class === key ? [i + 1] : []));
		next = dropLevels(own, new Set(places.slice(level)));
	}
	return {char: next, result: run(next, idx, opts)};
}

/** The options with weapon masteries. If the party switched them off, the stored choices still must fit when they come back. */
function withMasteries (opts) {
	const policy = opts?.sourcePolicy;
	return policy?.variants ? {...opts, sourcePolicy: {...policy, variants: {...policy.variants, mastery: null}}} : opts;
}

/** Cuts the lists that another class feeds too, such as the weapon masteries, to what is left. */
function fitPools (char, result) {
	const over = result.pools.filter(p => p.value.length > p.limit);
	return over.length ? {...char, pools: {...char.pools, ...Object.fromEntries(over.map(p => [p.id, p.value.slice(0, p.limit)]))}} : char;
}

/**
 * Takes a class away, with its levels, its subclass and its Answers. The start class stays: `pick` changes it. Throws a
 * RangeError for it and for a class that the character does not have. Returns `{char, result}` like `answer`.
 */
export function removeClass (char, idx, key, opts) {
	const {levels} = char;
	if (!countOf(levels, key) || levels[0].class === key) throw new RangeError(`Not a second class of this character: ${String(key)}`);
	const before = run(char, idx, opts);
	const owned = new Set([...before.choices, ...before.pools].filter(d => ownsClassDecision(d, key)).map(d => d.id));
	const isOwned = id => owned.has(id) || [`spells:${key}:`, `opt:${key}:`, `opt:${key}|`, `cls:${slug(key)}:`].some(start => id.startsWith(start));
	const rest = store => Object.fromEntries(Object.entries(store || {}).filter(([id]) => !isOwned(id)));
	const own = structuredClone(char);
	const {[key]: _gone, ...subclasses} = own.subclasses || {};
	const gone = new Set(levels.flatMap((l, i) => (l.class === key ? [i + 1] : [])));
	const kept = dropLevels({...own, subclasses, choices: rest(own.choices), pools: rest(own.pools)}, gone);
	const next = fitPools(kept, run(kept, idx, withMasteries(opts)));
	return {char: next, result: run(next, idx, opts)};
}
