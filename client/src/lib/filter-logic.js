// The rules of a 5etools-style filter. A filter state maps a group id to {value: "in" | "out"}.
// A group for numbers, such as the armor class, maps to {from, to} instead. Each side can be missing.
// Each other group has a mode for included values ("or", "and", "xor") and one for excluded values ("or", "and").
// The groups themselves combine with "and" or "or". This file has no React code, so tests can run it.

export const MODES_IN = ["or", "and", "xor"];
export const MODES_OUT = ["or", "and"];

const asList = raw => (Array.isArray(raw) ? raw : raw == null ? [] : [raw]).map(String);

/** "in", "out" or nothing for a value of a group. The values come from the data, so only what the player picked counts. */
export const pickedAs = (picked, value) => (Object.hasOwn(picked, String(value)) ? picked[String(value)] : null);

/** Whether the picked part of a group is a range of numbers. */
const isRange = picked => Number.isFinite(picked?.from) || Number.isFinite(picked?.to);

/** The two sides of a range. "15 to 12" means 12 to 15, so that a half typed number does no harm. */
const sides = ({from, to}) => (from != null && to != null && from > to ? {from: to, to: from} : {from, to});

/** True when a row passes the filters. `row.values[groupId]` is a value or a list of values. */
export function rowMatches (row, state, modes, combine) {
	const results = [];
	for (const [group, picked] of Object.entries(state)) {
		if (isRange(picked)) {
			const n = row.values?.[group];
			const {from, to} = sides(picked);
			results.push(typeof n === "number" && n >= (from ?? -Infinity) && n <= (to ?? Infinity));
			continue;
		}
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
	const now = pickedAs(picked, key);
	if (!now) picked[key] = "in";
	else if (now === "in") picked[key] = "out";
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

/** Set one side of a range: `side` is "from" or "to", and null opens this side. */
export function setRange (state, group, side, value) {
	return {...state, [group]: Object.fromEntries(Object.entries({...state[group], [side]: value}).filter(([, v]) => Number.isFinite(v)))};
}

/** The name of a number of a range group: the label of its option, such as "1/4", or the number with its unit. */
export function rangeLabel (filter, n) {
	return filter.options?.find(o => o.value === n)?.label ?? (filter.format ? filter.format(n) : filter.unit ? `${n} ${filter.unit}` : String(n));
}

/** "2 – 5", "≥ 2" or "≤ 5", with the names of the numbers. */
export function rangeText (range, filter = {}) {
	const {from, to} = sides(range);
	const name = n => rangeLabel(filter, n);
	if (from == null) return `≤ ${name(to)}`;
	return to == null ? `≥ ${name(from)}` : from === to ? name(from) : `${name(from)} – ${name(to)}`;
}

// A slider moves over the numbers that the entries have, in even steps. So "1 cp" and "10,000 gp" fit on one track, and
// each step changes the list. A handle at its end leaves this side open.

/** The two handles of a slider over `steps` as positions: [low, high]. A number between two steps goes to the one inside the range. */
export function handlesOf (steps, picked) {
	const {from, to} = sides(picked || {});
	const last = steps.length - 1;
	const low = from == null ? 0 : steps.findIndex(n => n >= from);
	const high = to == null ? last : steps.findLastIndex(n => n <= to);
	return [low < 0 ? last : low, Math.max(high, 0)];
}

/** The state after a handle ("from" or "to") moved to a position. A handle stops at the other one. */
export function moveHandle (state, group, steps, side, position) {
	const [low, high] = handlesOf(steps, state[group]);
	const at = side === "from" ? Math.min(Math.max(position, 0), high) : Math.max(Math.min(position, steps.length - 1), low);
	const {from, to} = sides(state[group] || {});
	const atEnd = at === (side === "from" ? 0 : steps.length - 1);
	const range = {from, to, [side]: atEnd ? null : steps[at]};
	return {...state, [group]: Object.fromEntries(Object.entries(range).filter(([, v]) => Number.isFinite(v)))};
}

/** The handle that a touch of the track moves: the nearer one, or null while both stand where the touch is. */
export function nearestHandle ([low, high], position) {
	if (low === high) return position < low ? "from" : position > low ? "to" : null;
	return Math.abs(position - low) < Math.abs(position - high) ? "from" : "to";
}

/** The distinct values of one group in the rows. */
const valuesOf = (rows, id) => [...new Set(rows.flatMap(r => [r.values?.[id]].flat()).filter(v => v != null && v !== ""))];

/**
 * A group with the values of the rows as its options: [filter], or [] when it could not split the list: the rows have no
 * value, or all have the same one. `order` lists the values
 * that come first, `names` maps a value to its label, and `more` has other parts of the filter, such as `folded`.
 */
export function choiceGroup (rows, id, label, {order = [], names, ...more} = {}) {
	const rank = v => (order.includes(v) ? order.indexOf(v) : order.length);
	const options = valuesOf(rows, id).map(String)
		.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, "en", {numeric: true}))
		.map(v => ({value: v, label: names?.get(v) ?? v}));
	const splits = options.length > 1 || (options.length === 1 && rows.some(r => ![r.values?.[id]].flat().some(v => String(v) === options[0].value)));
	return splits ? [{id, label, options, ...more}] : [];
}

/** A group for numbers: [filter], or [] when the rows do not have two different numbers. */
export function rangeGroup (rows, id, label, more = {}) {
	const steps = valuesOf(rows, id).filter(Number.isFinite).sort((a, b) => a - b);
	return steps.length > 1 ? [{id, label, kind: "range", options: [], steps, ...more}] : [];
}

/** The state without one entry of the summary: a value, or the whole range. */
export function removePill (state, pill) {
	const picked = {...(state[pill.groupId] || {})};
	if (pill.state === "range") return {...state, [pill.groupId]: {}};
	delete picked[pill.value];
	return {...state, [pill.groupId]: picked};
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
	const flat = state => Object.entries(state || {})
		.flatMap(([group, picked]) => Object.entries(picked || {}).map(([value, s]) => `${group}\n${value}\n${s}`))
		.sort().join("\n\n");
	return flat(a) === flat(b);
}

/** The active values of all groups as a flat list for the summary: [{group, groupId, value, label, state}]. A range is one entry. */
export function activePills (filters, state) {
	const out = [];
	for (const f of filters) {
		const picked = state[f.id] || {};
		if (isRange(picked)) out.push({groupId: f.id, group: f.label, value: "range", label: rangeText(picked, f), state: "range"});
		else for (const o of f.options) {
			const s = pickedAs(picked, o.value);
			if (s) out.push({groupId: f.id, group: f.label, value: String(o.value), label: o.label, state: s});
		}
	}
	return out;
}
