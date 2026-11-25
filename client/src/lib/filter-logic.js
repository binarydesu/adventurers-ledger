// The rules of a 5etools-style filter. A filter state maps a group id to {value: "in" | "out"}.
// Each group has a mode for included values ("or", "and", "xor") and one for excluded values ("or", "and").
// The groups themselves combine with "and" or "or". This file has no React code, so tests can run it.

export const MODES_IN = ["or", "and", "xor"];
export const MODES_OUT = ["or", "and"];

const asList = raw => (Array.isArray(raw) ? raw : raw == null ? [] : [raw]).map(String);

/** True when a row passes the filters. `row.values[groupId]` is a value or a list of values. */
export function rowMatches (row, state, modes, combine) {
	const results = [];
	for (const [group, picked] of Object.entries(state)) {
		const entries = Object.entries(picked || {});
		if (!entries.length) continue;
		const has = new Set(asList(row.values?.[group]));
		const inc = entries.filter(([, s]) => s === "in").map(([v]) => v);
		const exc = entries.filter(([, s]) => s === "out").map(([v]) => v);
		const mode = modes?.[group] || {};
		let ok = true;
		if (inc.length) {
			if (mode.in === "and") ok = inc.every(v => has.has(v));
			else if (mode.in === "xor") ok = inc.filter(v => has.has(v)).length === 1;
			else ok = inc.some(v => has.has(v));
		}
		if (ok && exc.length) ok = !(mode.out === "and" ? exc.every(v => has.has(v)) : exc.some(v => has.has(v)));
		results.push(ok);
	}
	if (!results.length) return true;
	return combine === "or" ? results.some(Boolean) : results.every(Boolean);
}

/** One click on a value: show only it, then hide it, then reset it. Returns a new state. */
export function cycleValue (state, group, value) {
	const picked = {...(state[group] || {})};
	const key = String(value);
	if (!picked[key]) picked[key] = "in";
	else if (picked[key] === "in") picked[key] = "out";
	else delete picked[key];
	return {...state, [group]: picked};
}

/** Set every option of a group to "in", to "out", or (with null) clear the group. */
export function setGroup (state, group, options, to) {
	const picked = {};
	if (to) for (const o of options) picked[String(o.value)] = to;
	return {...state, [group]: picked};
}

/** The active values of all groups as a flat list for the summary: [{group, groupId, value, label, state}]. */
export function activePills (filters, state) {
	const out = [];
	for (const f of filters) {
		const picked = state[f.id] || {};
		for (const o of f.options) {
			const s = picked[String(o.value)];
			if (s) out.push({groupId: f.id, group: f.label, value: String(o.value), label: o.label, state: s});
		}
	}
	return out;
}
