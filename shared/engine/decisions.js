// Decisions: the one place that writes Answers into a Character document.
// A Decision is a Choice or a Pool (see GLOSSARY.md). Every call takes a document and the data index,
// and returns the next document with a fresh `evaluate` result, so no caller holds a stale result.
import {evaluate} from "./evaluate.js";
import {cryptoRandInt} from "../dice.js";
import {entKey, STANDARD_ARRAY} from "../util.js";
import {classKey} from "./data-index.js";
import {availableOptions, assignArray, classAbilityPriority, pickOne, pickMany, randomChoiceValue, rollAbilityScores} from "./randomize.js";

const isEmpty = value => value == null || (Array.isArray(value) && value.length === 0);

/** Run evaluate for a document. `opts` can carry `sourcePolicy`. */
function run (char, idx, opts) {
	return evaluate(char, idx, opts?.sourcePolicy ? {sourcePolicy: opts.sourcePolicy} : undefined);
}

/**
 * Store the Answer for one Decision.
 * `id` must be the id of a Decision that `evaluate` lists for this document. Other ids throw a RangeError.
 * `null` or an empty list removes the Answer.
 * Returns `{char, result}`: the next document and its evaluation. The input document does not change.
 */
export function answer (char, idx, id, value, opts) {
	const current = run(char, idx, opts);
	const choice = current.choices.find(c => c.id === id);
	const pool = choice ? null : current.pools.find(p => p.id === id);
	if (!choice && !pool) throw new RangeError(`Not a decision of this character: ${String(id)}`);
	const next = structuredClone(char);
	if (pool) {
		next.pools = write(next.pools, id, value, false);
	} else if (choice.storage === "subclasses") {
		next.subclasses = write(next.subclasses, id.slice("subclass:".length), value, true);
	} else {
		next.choices = write(next.choices, id, value, true);
	}
	return {char: next, result: run(next, idx, opts)};
}

/** A copy of `store` with one key set or removed. The key comes from an evaluated Decision, never from raw input. */
function write (store, key, value, dropEmpty) {
	const out = {...(store || {})};
	if (dropEmpty && isEmpty(value)) delete out[key];
	else out[key] = value;
	return out;
}

// Where each Pick lives, which index map holds its entries, and which Answer ids belong to it.
const PICKS = {
	species: {map: "races", prefixes: [/^species:/]},
	background: {map: "backgrounds", prefixes: [/^bg:/, /^origin:/]},
	class: {map: "classes", prefixes: [/^L\d+:/, /^feat:L\d+:/]},
};

/** The type of the pick that produced a Decision. A feat Decision belongs to the pick that granted the feat. */
const rootType = d => (d.origin?.from ?? d.origin)?.type;

/**
 * True when a Pool came from the old pick. A Pool that grants a feat has the feat origin, so `rootType` finds the pick behind it.
 * A Pool with no origin (weapon mastery, expertise) depends on the class. A subclass Pool belongs to its class.
 */
function ownsPool (pool, which, oldClass) {
	const type = rootType(pool);
	if (which !== "class") return type === which;
	if (type == null) return true;
	const root = pool.origin?.from ?? pool.origin;
	return (type === "class" || type === "subclass") && (root.classKey == null || root.classKey === oldClass);
}

/**
 * Change the species, the background or the level 1 class. `which` is "species", "background" or "class".
 * Every Answer that came from the old pick is deleted, so it cannot match the new pick by accident.
 * The Pools of the old pick go too, and so does the subclass Answer of the old class.
 * The same pick again changes nothing. An unknown `which` or `key` throws a RangeError.
 * Returns `{char, result}` like `answer`.
 */
export function pick (char, idx, which, key, opts) {
	const spec = Object.hasOwn(PICKS, which) ? PICKS[which] : null;
	if (!spec) throw new RangeError(`Not a Pick: ${String(which)}`);
	if (typeof key !== "string" || !idx[spec.map].has(key)) throw new RangeError(`Unknown ${which}: ${String(key)}`);
	const old = which === "class" ? char.levels?.[0]?.class : char[which]?.key;
	if (old === key) return {char, result: run(char, idx, opts)};

	const before = run(char, idx, opts);
	const fromOld = new Set(before.choices.filter(d => rootType(d) === which).map(d => d.id));
	const owned = id => fromOld.has(id) || spec.prefixes.some(re => re.test(id));
	const ownedPools = new Set(before.pools.filter(p => ownsPool(p, which, old)).map(p => p.id));
	const next = structuredClone(char);
	next.choices = Object.fromEntries(Object.entries(next.choices || {}).filter(([id]) => !owned(id)));
	next.pools = Object.fromEntries(Object.entries(next.pools || {}).filter(([id]) => !ownedPools.has(id)));
	if (which === "class") {
		const levels = next.levels || [];
		next.levels = levels.length ? levels.map(l => (l.class === old ? {...l, class: key} : l)) : [{class: key, hp: null}];
		next.subclasses = Object.fromEntries(Object.entries(next.subclasses || {}).filter(([classKey]) => classKey !== old));
	} else {
		next[which] = {key};
	}
	return {char: next, result: run(next, idx, opts)};
}

/** The open Decisions of an evaluation result: Choices and Pools alike. */
export function open (result) {
	return [...result.choices, ...result.pools].filter(d => d.missing);
}

/**
 * Fill open Decisions with random valid Answers. A Decision can unlock another one, so this repeats until none is open.
 * With `ids`, only those Decisions change, and each one is cleared first (a re-roll). "abilities" rolls new scores.
 * `opts`: `{ids, rand, sourcePolicy}`. Returns `{char, result}` like `answer`.
 */
export function fill (charIn, idx, {ids = null, rand = cryptoRandInt, sourcePolicy} = {}) {
	const char = structuredClone(charIn);
	char.choices = char.choices || {};
	char.pools = char.pools || {};
	char.subclasses = char.subclasses || {};
	const only = ids ? new Set(ids) : null;
	for (const id of only || []) clear(char, idx, id, rand);
	for (let round = 0; round < 12; ++round) {
		const res = run(char, idx, {sourcePolicy});
		let changed = false;
		const primary = classAbilityPriority(idx.classes.get(char.levels?.[0]?.class));
		for (const c of res.choices) {
			if (!c.missing || (only && !only.has(c.id))) continue;
			if (c.id === "abilities") {
				// The class may have been picked in this round: use its priorities, not the old ones.
				const prio = classAbilityPriority(idx.classes.get(char.levels?.[0]?.class));
				const ab = char.abilities || {};
				const values = ab.method === "roll" && Array.isArray(ab.rolled) && ab.rolled.length === 6 ? ab.rolled : STANDARD_ARRAY;
				char.abilities = {...ab, method: values === STANDARD_ARRAY ? "standard" : "roll", base: assignArray(values, prio)};
				changed = true;
			} else if (c.id === "species" || c.id === "background" || c.id === "class") {
				if (fillPick(char, c.id, idx, sourcePolicy ?? char.sourcePolicy, rand)) changed = true;
			} else {
				const v = randomChoiceValue(c, {...res, idx}, primary, rand);
				if (v === undefined) continue;
				if (c.storage === "subclasses") char.subclasses[c.id.slice("subclass:".length)] = v;
				else char.choices[c.id] = v;
				changed = true;
			}
		}
		for (const p of res.pools) {
			if (!p.missing || (only && !only.has(p.id))) continue;
			const need = Math.min(p.limit, p.options.length) - p.value.length;
			const remaining = p.options.map(o => o.value).filter(v => !p.value.includes(v));
			if (need <= 0 || !remaining.length) continue;
			char.pools[p.id] = [...p.value, ...pickMany(remaining, need, rand)];
			changed = true;
		}
		if (!changed) break;
	}
	return {char, result: run(char, idx, {sourcePolicy})};
}

/** Clear one Decision before a re-roll. The ids come from the caller, so only delete, never assign. */
function clear (char, idx, id, rand) {
	if (id === "abilities") {
		const rolled = rollAbilityScores(rand);
		char.abilities = {method: "roll", rolled, base: assignArray(rolled, classAbilityPriority(idx.classes.get(char.levels?.[0]?.class)))};
	} else if (id.startsWith("subclass:")) delete char.subclasses[id.slice("subclass:".length)];
	else if (Object.hasOwn(char.pools, id)) char.pools[id] = [];
	else delete char.choices[id];
}

/** Choose a random species, background or (level 1) class for a character that has none. */
function fillPick (char, which, idx, sourcePolicy, rand) {
	const avail = availableOptions(idx, char.ruleset === "2014" ? "2014" : "2024", sourcePolicy);
	if (which === "class") {
		const cls = pickOne(avail.classes, rand);
		if (!cls) return false;
		char.levels = [{class: classKey(cls), hp: null}];
		return true;
	}
	const ent = pickOne(which === "species" ? avail.species : avail.backgrounds, rand);
	if (!ent) return false;
	char[which] = {key: entKey(ent.name, ent.source)};
	return true;
}
