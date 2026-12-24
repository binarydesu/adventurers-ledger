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

/** Set exactly these values of a group to `to` ("in" or "out"). Other values of the group reset, unless `additive` is set. */
export function setValues (state, group, values, to, additive = false) {
	const picked = additive ? {...(state[group] || {})} : {};
	for (const v of values) picked[String(v)] = to;
	return {...state, [group]: picked};
}

// The quick buttons of the source group. A source belongs to the first button that lists its group.
export const SOURCE_QUICK = [
	{id: "core", groups: ["core", "supplement", "setting", "setting-alt", "supplement-alt", "other"]},
	{id: "adventures", groups: ["adventure"]},
	{id: "ua", groups: ["ua"]},
	{id: "homebrew", groups: ["homebrew"]},
];

/** Quick buttons for the source group: [{id, values}] with the values of the options that fit, and no empty button. */
export function quickGroups (options, groupOf) {
	return SOURCE_QUICK
		.map(q => ({id: q.id, values: options.filter(o => q.groups.includes(groupOf(String(o.value)) || "other")).map(o => String(o.value))}))
		.filter(q => q.values.length);
}

/** True when two filter states pick the same values. Groups without a picked value do not count. */
export function sameFilterState (a, b) {
	const flat = state => Object.entries(state || {}).flatMap(([group, picked]) => Object.entries(picked || {}).map(([value, s]) => `${group}\n${value}\n${s}`)).sort().join("\n\n");
	return flat(a) === flat(b);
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
