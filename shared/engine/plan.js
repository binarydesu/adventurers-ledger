// The plan of the player for the levels to come. A character holds only what the plan adds: the classes of the later
// levels and the answers to their decisions. There is no second copy of the character, so nothing can differ: the
// character always comes first, and `evaluate` computes the planned levels from the data of today.
//
// `plan.levels` and the lists in `plan.pools` count from the start of the character. An entry at a place that the
// character fills by now has no effect. An empty place in a list is null.
import {evaluate} from "./evaluate.js";
import {openByAge} from "./decisions.js";

const MAX_LEVEL = 20;
const EMPTY = {levels: [], subclasses: {}, choices: {}, pools: {}};
const isEmpty = v => v == null || (Array.isArray(v) && !v.length);
const run = (char, idx, opts) => evaluate(char, idx, opts?.sourcePolicy ? {sourcePolicy: opts.sourcePolicy} : undefined);
const decisions = result => [...result.choices, ...result.pools];
const asksFor = d => d.limit ?? d.count ?? 1;
const storedIn = d => (d.storage === "subclasses" ? "subclasses" : "choices");
const keyOf = d => (d.storage === "subclasses" ? d.id.slice("subclass:".length) : d.id);

export const planOf = char => ({...EMPTY, ...char.plan});
/** The highest level that the plan has, or the level of the character. */
export const plannedLevel = char => Math.max(char.levels.length, planOf(char).levels.length);
export const hasPlan = char => plannedLevel(char) > char.levels.length;

/** The character with an own list of answers in `own` and the plan behind it. Each store can have names of any kind. */
const behind = (own, planned) => Object.fromEntries([...Object.entries(planned || {}), ...Object.entries(own || {}).filter(([, v]) => !isEmpty(v))]);

/**
 * The list of a pool: what the character has, then the planned entries up to `limit`. `own` has only the entries that
 * count at the level. For example, a spell that the class now always has prepared gives its place free.
 */
function filled (own, planned, limit) {
	const out = [...own];
	for (const key of (planned || []).slice(own.length, limit)) if (key && !out.includes(key)) out.push(key);
	return out;
}

/**
 * The character at a planned level, without the plan itself. Returns {char, result, own}: `own` has, for each list, the
 * entries that the character itself has. `now` is the evaluation of the
 * character of today: an answer that it does not list comes from a level that the character lost, so the plan is
 * more important there.
 */
export function atLevel (char, idx, level, now, opts) {
	const {plan: _plan, ...own} = char;
	const plan = planOf(char);
	const listed = new Set(now.choices.map(c => keyOf(c)));
	const current = store => Object.fromEntries(Object.entries(own[store] || {}).filter(([id]) => listed.has(id) || !Object.hasOwn(plan[store], id)));
	const next = {
		...own,
		levels: [...own.levels, ...plan.levels.slice(own.levels.length)].slice(0, level).map((l, i) => (own.levels[i] ? l : {...l, hp: null})),
		subclasses: behind(current("subclasses"), plan.subclasses),
		choices: behind(current("choices"), plan.choices),
	};
	let result = run(next, idx, opts);
	const mine = new Map(result.pools.map(p => [p.id, p.value]));
	const ownOf = id => mine.get(id) || own.pools?.[id] || [];
	if (!Object.keys(plan.pools).length) return {char: next, result, own: ownOf};
	// A list of spells can open the next one (a prepared spell must be in the spellbook), so this runs until it is stable.
	for (let round = 0; round < 3; round++) {
		const pools = {...next.pools};
		for (const p of result.pools) if (Object.hasOwn(plan.pools, p.id)) pools[p.id] = filled(ownOf(p.id), plan.pools[p.id], p.limit);
		if (JSON.stringify(pools) === JSON.stringify(next.pools)) break;
		next.pools = pools;
		result = run(next, idx, opts);
	}
	return {char: next, result, own: ownOf};
}

/** The ids of the decisions that a level brings: new ones, and the ones that ask for more than one level before. */
export function broughtBy (before, after) {
	const asked = new Map(decisions(before).map(d => [d.id, asksFor(d)]));
	return new Set(decisions(after).filter(d => !asked.has(d.id) || asksFor(d) > asked.get(d.id)).map(d => d.id));
}

const clean = plan => (plan.levels.length || Object.keys(plan.choices).length || Object.keys(plan.subclasses).length || Object.keys(plan.pools).length ? plan : undefined);
const withPlan = (char, plan) => {
	const {plan: _plan, ...own} = char;
	const next = clean(plan);
	return next ? {...own, plan: next} : own;
};

/** Plan the class of a level. The levels between get the same class. `null` removes this level and all after it. */
export function planClass (char, level, classKey) {
	const plan = planOf(char);
	if (level <= char.levels.length || level > MAX_LEVEL) return char;
	if (classKey === null) {
		const levels = plan.levels.slice(0, level - 1);
		return withPlan(char, levels.length > char.levels.length ? {...plan, levels} : EMPTY);
	}
	const last = char.levels.at(-1)?.class || classKey;
	const levels = Array.from({length: Math.max(plan.levels.length, level)}, (_, i) => ({class: (i === level - 1 ? classKey : (char.levels[i] || plan.levels[i])?.class) || last, hp: null}));
	return withPlan(char, {...plan, levels});
}

/**
 * Take the changes of one planned level into the plan. `shown` is what `atLevel` gave, and `changed` is the character
 * after the change of the player. An entry of a list that the character itself has stays.
 */
export function planAnswers (char, shown, changed) {
	const plan = structuredClone(planOf(char));
	for (const store of ["choices", "subclasses"]) {
		const next = new Map(Object.entries(plan[store]));
		const [before, after] = [shown.char[store] || {}, changed[store] || {}];
		for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
			if (JSON.stringify(before[id]) === JSON.stringify(after[id])) continue;
			if (isEmpty(after[id])) next.delete(id);
			else next.set(id, after[id]);
		}
		plan[store] = Object.fromEntries(next);
	}
	const pools = new Map(Object.entries(plan.pools));
	for (const p of shown.result.pools) {
		const own = shown.own(p.id);
		const [before, after] = [shown.char.pools?.[p.id] || [], changed.pools?.[p.id] || []];
		if (JSON.stringify(before) === JSON.stringify(after)) continue;
		const places = Array.from({length: Math.max(p.limit, pools.get(p.id)?.length || 0)}, (_, i) => pools.get(p.id)?.[i] ?? null);
		const free = i => i >= own.length && i < p.limit && (!places[i] || own.includes(places[i]));
		for (let i = own.length; i < p.limit; i++) if (places[i] && !after.includes(places[i])) places[i] = null;
		for (const key of after) {
			if (own.includes(key) || places.slice(own.length, p.limit).includes(key)) continue;
			const later = places.indexOf(key);
			if (later >= p.limit) places[later] = null;
			const at = places.findIndex((_, i) => free(i));
			if (at >= 0) places[at] = key;
		}
		while (places.length && !places.at(-1)) places.pop();
		if (places.some((key, i) => key && i >= own.length)) pools.set(p.id, places);
		else pools.delete(p.id);
	}
	plan.pools = Object.fromEntries(pools);
	return withPlan(char, plan);
}

/** Whether the plan has something for a decision that is still open. */
const plannedFor = (plan, d) => (d.limit === undefined ? plan[storedIn(d)][keyOf(d)] : (plan.pools[d.id] || []).slice(d.value.length, d.limit).filter(Boolean));

/**
 * Give a character that just gained a level the planned answers. `before` is the evaluation of the old level.
 * An answer that the game data or the sources of the party do not have any more is not taken: `lost` names it, and
 * the decision stays open for the player. Returns {char, result, taken, lost: [{id, value}]}.
 */
export function takePlan (charIn, idx, before, opts) {
	const plan = planOf(charIn);
	let char = structuredClone(charIn);
	// An answer from a level that the character lost gives way to the plan.
	const listed = new Set(before.choices.map(keyOf));
	for (const store of ["choices", "subclasses"]) char[store] = Object.fromEntries(Object.entries(char[store] || {}).filter(([id]) => listed.has(id) || !Object.hasOwn(plan[store], id)));
	let result = run(char, idx, opts);
	const [taken, lost] = [new Map(), new Map()];
	// An answer can open the next decision, for example a feat with a choice of its own.
	for (let round = 0; round < 12; round++) {
		const fresh = new Set(openByAge(before, result).fresh);
		const d = decisions(result).find(x => fresh.has(x.id) && !taken.has(x.id) && !lost.has(x.id) && !isEmpty(plannedFor(plan, x)));
		if (!d) break;
		const isPool = result.pools.includes(d);
		const own = isPool ? d.value : [];
		const value = plannedFor(plan, d);
		const next = structuredClone(char);
		if (isPool) next.pools = behind({[d.id]: filled(own, plan.pools[d.id], d.limit)}, next.pools);
		else next[storedIn(d)] = behind({[keyOf(d)]: value}, next[storedIn(d)]);
		let after = run(next, idx, opts);
		const same = decisions(after).find(x => x.id === d.id);
		if (isPool) {
			// Entries that are no option (any more) do not count, so only the valid ones go into the character.
			const options = new Set(same?.options.map(o => String(o.value)));
			const valid = next.pools[d.id].filter(v => own.includes(v) || options.has(String(v)));
			const gone = next.pools[d.id].filter(v => !valid.includes(v));
			if (gone.length) {
				next.pools[d.id] = valid;
				after = run(next, idx, opts);
				lost.set(d.id, gone);
			}
			if (valid.length === own.length) continue;
		} else if (!same || same.missing) {
			lost.set(d.id, value);
			continue;
		}
		if (!lost.has(d.id)) taken.set(d.id, value);
		char = next;
		result = after;
	}
	return {char: tidyPlan(char), result, taken: [...taken.keys()], lost: [...lost].map(([id, value]) => ({id, value}))};
}

/** The character without the parts of the plan that it has reached. */
export function tidyPlan (char) {
	const plan = planOf(char);
	if (plan.levels.length <= char.levels.length) return withPlan(char, EMPTY);
	const rest = store => Object.fromEntries(Object.entries(plan[store]).filter(([id]) => isEmpty(char[store]?.[id])));
	return withPlan(char, {...plan, choices: rest("choices"), subclasses: rest("subclasses")});
}
