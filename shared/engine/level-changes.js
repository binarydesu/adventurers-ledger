// What a new level changes, and which one choice it lets the player replace. Both compare two results of `evaluate`:
// the character before the level and the character with it.
import {ruleFor} from "./rule-differences.js";

const SPELL_POOL = /^spells:.*:(cantrips|known|prepared|book)$/;

/** The value of the next pick of the same option in a Pool: "key", then "key*2". */
const furtherPick = value => {
	const [, key, n] = /^(.*?)(?:\*(\d+))?$/s.exec(String(value));
	return `${key}*${(Number(n) || 1) + 1}`;
};

/** The values that change: [{kind, from, to, name?, level?, labelKey?, params?}]. */
export function levelChanges (before, after) {
	const out = [];
	const [a, b] = [before.sheet, after.sheet];
	const add = (kind, from, to, extra = {}) => {
		if (from !== to) out.push({kind, from, to, ...extra});
	};
	add("hp", a.hp.max, b.hp.max);
	add("pb", a.pb, b.pb);
	add("pbDie", a.pbDie, b.pbDie);
	const [ptsA, ptsB] = [a.spellcasting.points, b.spellcasting.points];
	add("spellPoints", ptsA?.max || 0, ptsB?.max || 0);
	add("spellPointsLevel", ptsA?.level || 0, ptsB?.level || 0);
	for (let i = 0; i < 9 && !ptsA && !ptsB; ++i) add("slots", a.spellcasting.slots[i] || 0, b.spellcasting.slots[i] || 0, {level: i + 1});
	const [pa, pb] = [a.spellcasting.pact, b.spellcasting.pact];
	add("pactCount", pa?.count || 0, pb?.count || 0);
	add("pactLevel", pa?.level || 0, pb?.level || 0);
	const limits = new Map(before.pools.map(p => [p.id, p.limit]));
	for (const p of after.pools) if (SPELL_POOL.test(p.id)) add("spells", limits.get(p.id) || 0, p.limit, {labelKey: p.labelKey, params: p.params});
	const most = new Map(a.resources.map(r => [r.id, r]));
	const uses = r => (r?.unlimited ? null : r?.max || 0);
	for (const r of b.resources) add("resource", uses(most.get(r.id)), uses(r), {name: r.name});
	return out;
}

/**
 * The choices that a new level of `classKey` lets the player replace, one entry of each:
 * [{id, choice, labelKey, params, value, options}]. `value` is what the character has, `options` is what can take its
 * place. A class without a rule in `levelSwaps` has none. `choice` marks a choice that holds one plain value.
 */
export function levelSwaps (before, after, classKey) {
	const years = ruleFor(after.ruleset, "levelSwaps");
	const name = String(classKey).split("|")[0];
	const rules = Object.hasOwn(years, name) ? years[name] : [];
	const out = [];
	const offer = (d, old, value, choice) => {
		const options = d.options.filter(o => !value.includes(o.value) && !old.includes(o.value));
		// Only what the character had before this level can go. A choice of the new level is still open. Of an option that the
		// character has more than once, the last pick can go.
		const mine = old.filter(v => value.includes(v) && !value.includes(furtherPick(v)));
		if (!mine.length || !options.length) return;
		const {id, labelKey, params} = d;
		const labelOf = v => d.options.find(o => o.value === v)?.label || v;
		out.push({id, choice, labelKey, params, value: mine.map(v => ({value: v, label: labelOf(v)})), options});
	};
	for (const rule of rules) {
		for (const pool of after.pools) {
			const fits = pool.id === `spells:${classKey}:${rule}` || (pool.origin?.classKey === classKey && pool.types?.includes(rule));
			if (fits) offer(pool, before.pools.find(p => p.id === pool.id)?.value || [], pool.value, false);
		}
		for (const c of after.choices) {
			if (c.type !== "entity" && c.type !== "feat" && c.kind !== "feat") continue;
			if (c.origin?.classKey !== classKey || String(c.origin?.feature || "").toLowerCase() !== rule || typeof c.value !== "string") continue;
			offer(c, before.choices.filter(x => x.id === c.id && typeof x.value === "string").map(x => x.value), [c.value], true);
		}
	}
	return out;
}

/** The new answer for a swap: the old entry goes, and the new one takes its place. */
export function swapped (result, swap, from, to) {
	if (swap.choice) return to;
	const pool = result.pools.find(p => p.id === swap.id);
	// One more pick of the option that goes is the same option.
	if (to === furtherPick(from)) return pool.value;
	return pool.value.map(v => (v === from ? to : v));
}
