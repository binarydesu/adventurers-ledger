// The fields of a character document, and how two writers change it at the same time. A save sends only the
// fields that changed. The newest value of each field wins. This module knows no rules of the game, so the
// server can use it without the rules engine. Client and server use the same functions.
//
// A field name is a group ("currency"), or a group and a key ("currency/gp", "inventory/<id>"). The groups below
// are the whole list: the server refuses every other name.
//
// A value of null means that the field is not there. The change of a removed list entry has the value null.

/** One field each, with one value. */
const WHOLE = [
	"name", "ruleset", "sourcePolicy", "abilities", "species", "background", "levels", "plan", "startingGear", "actionList", "criticalRule",
	"portrait", "crest", "avatar", "picture",
	"state.hp.current", "state.hp.temp", "state.deathSaves", "state.pactUsed", "state.exhaustion", "state.concentration",
	"state.inspiration", "state.wildShape", "state.xp", "state.spellPoints",
	"state.turns", "state.ended", "state.cover",
];
/** A document without a value for one of these does not have the field at all. The others have null. */
const ABSENT_WHEN_EMPTY = ["startingGear", "actionList", "criticalRule", "plan", "state.xp", "state.spellPoints", "state.turns", "state.ended", "state.cover"];
/** Each key is a field. The spell slots are an array, and each index is a key. */
const MAPS = [
	"subclasses", "choices", "pools", "copiedSpells", "details", "currency",
	"state.hitDiceUsed", "state.slotsUsed", "state.resourcesUsed", "state.companionHp", "state.scoreChange", "state.modes", "state.paid",
	"state.spellEffects", "state.timers",
];
/** Lists of objects with an id. Each entry is a field. */
const LISTS = [
	"inventory", "customModifiers", "customDefenses", "customResources", "effects", "companions", "journal",
	"state.concentrationChecks", "state.masteryMarks",
];
/** Lists of plain texts without a fixed order. Each text is a field with the value true. */
const SETS = ["favorites", "state.conditions", "state.activeEffects"];
/** The order of these lists is a field of its own: "order:inventory" has the ids. */
const ORDERED = ["inventory", "customModifiers", "customDefenses", "customResources", "effects", "companions", "journal"];

const KINDS = new Map([
	...WHOLE.map(g => [g, "whole"]), ...MAPS.map(g => [g, "map"]), ...LISTS.map(g => [g, "list"]), ...SETS.map(g => [g, "set"]),
	...ORDERED.map(g => [`order:${g}`, "order"]),
]);

/** The names of all groups, without those of the order. */
export const FIELD_GROUPS = [...WHOLE, ...MAPS, ...LISTS, ...SETS];

/** How long the server keeps the time of a change. An older change cannot be compared any more. */
export const KEEP_MS = 30 * 24 * 3600e3;
const MAX_TIMES = 6000;
export const MAX_CHANGES = 4000;
const MAX_KEY = 200;

export class FieldError extends Error {}

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

/** The group and the key of a field name. null when the name is not in the list. */
export function parseField (field) {
	if (typeof field !== "string" || field.length > MAX_KEY + 40) return null;
	const cut = field.indexOf("/");
	const group = cut < 0 ? field : field.slice(0, cut);
	const key = cut < 0 ? null : field.slice(cut + 1);
	const kind = KINDS.get(group);
	if (!kind) return null;
	if (kind === "whole" || kind === "order") return key === null ? {kind, group, key} : null;
	if (!key || key.length > MAX_KEY || key in Object.prototype) return null;
	if (group === "state.slotsUsed" && !/^[0-8]$/.test(key)) return null;
	return {kind, group, key};
}

/** The groups of the play state that an older version does not know. The table of a DM with it refuses a whole request with one of them. */
const NEW_STATE = ["modes", "spellEffects", "masteryMarks", "paid", "timers", "turns", "ended", "cover"];
/** The same for the other groups. */
const NEW_GROUPS = ["criticalRule"];
export const isNewField = field => [...NEW_STATE.map(k => `state.${k}`), ...NEW_GROUPS].includes(String(field).split("/")[0]);
export function withoutNewFields (data) {
	const without = (entries, groups) => Object.fromEntries(Object.entries(entries).filter(([group]) => !groups.includes(group)));
	const known = without(data, NEW_GROUPS);
	return isObj(data.state) ? {...known, state: without(data.state, NEW_STATE)} : known;
}

/** These belong to the player alone. The DM and the other players never get them. */
const PRIVATE = ["journal", "plan"];
export const isPrivateField = field => PRIVATE.includes(String(field).replace(/^order:/, "").split("/")[0]);
/** The document as others may see it. */
export function withoutPrivate (data) {
	return Object.fromEntries(Object.entries(data).filter(([group]) => !PRIVATE.includes(group)));
}

/** Whether a field belongs to the play state, which the DM may change too. */
export function isStateField (field) {
	return typeof field === "string" && field.startsWith("state.");
}

/** Equal content. A property that is missing, null or false is the same: the server adds such properties. */
export function sameValue (a, b, inside = false) {
	const empty = v => v == null || (inside && v === false);
	if (a === b || (empty(a) && empty(b))) return true;
	if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => sameValue(v, b[i], true));
	if (!isObj(a) || !isObj(b)) return false;
	return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(k => sameValue(own(a, k), own(b, k), true));
}

const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : undefined);
const read = (data, group) => group.split(".").reduce((o, k) => (o == null ? undefined : o[k]), data);

/** A copy of `data` with another value for the group. */
function write (data, group, value) {
	const [first, ...rest] = group.split(".");
	const base = isObj(data) ? data : {};
	if (rest.length) return {...base, [first]: write(base[first], rest.join("."), value)};
	if (value === undefined) {
		const {[first]: _gone, ...others} = base;
		return others;
	}
	return {...base, [first]: value};
}

/** The key of each entry of a list. Old data can have the same id twice, so the second one gets a number. */
function keysOf (list) {
	const seen = new Map();
	return list.map(e => {
		const id = String(e?.id);
		const n = (seen.get(id) || 0) + 1;
		seen.set(id, n);
		return n > 1 ? `${id}#${n}` : id;
	});
}
const idOfKey = key => key.replace(/#\d+$/, "");
const listOf = (data, group) => {
	const list = read(data, group);
	return Array.isArray(list) ? list : [];
};

/** The keys and values of one group: Map(key -> value). */
function entriesOf (data, group, kind) {
	const value = read(data, group);
	if (kind === "map") return new Map(value && typeof value === "object" ? Object.entries(value).filter(([, v]) => v != null) : []);
	const list = listOf(data, group);
	if (kind === "set") return new Map(list.map(v => [String(v), true]));
	const keys = keysOf(list);
	return new Map(list.map((e, i) => [keys[i], e]));
}

/** Reads the fields of one document: field name -> value, or null. It reads each group once. */
function fieldReader (data) {
	const groups = new Map();
	return field => {
		const {kind, group, key} = parseField(field);
		if (kind === "whole") return read(data, group) ?? null;
		if (kind === "order") return keysOf(listOf(data, group.slice(6)));
		if (!groups.has(group)) groups.set(group, entriesOf(data, group, kind));
		return groups.get(group).get(key) ?? null;
	};
}

/** What changed between two documents: [{field, old, value}]. */
export function diffFields (prev, next) {
	const out = [];
	for (const [group, kind] of KINDS) {
		if (kind === "order") continue;
		const [a, b] = [read(prev, group), read(next, group)];
		if (a === b) continue;
		if (kind === "whole") {
			if (!sameValue(a, b)) out.push({field: group, old: a ?? null, value: b ?? null});
			continue;
		}
		const [before, after] = [entriesOf(prev, group, kind), entriesOf(next, group, kind)];
		for (const key of new Set([...before.keys(), ...after.keys()])) {
			const [old, value] = [before.get(key) ?? null, after.get(key) ?? null];
			if (!sameValue(old, value)) out.push({field: `${group}/${key}`, old, value});
		}
		if (!ORDERED.includes(group)) continue;
		// A new entry goes to the end without a word about the order.
		const usual = [...[...before.keys()].filter(k => after.has(k)), ...[...after.keys()].filter(k => !before.has(k))];
		const keys = [...after.keys()];
		if (usual.some((k, i) => k !== keys[i])) out.push({field: `order:${group}`, old: [...before.keys()], value: keys});
	}
	return out;
}

/** The list in the wanted order. An entry that the order does not know stays behind the entry before it. */
function arrange (list, order) {
	const place = new Map(order.map((k, i) => [k, i]));
	const keys = keysOf(list);
	const all = list.map((entry, i) => ({entry, key: keys[i]}));
	const out = all.filter(e => place.has(e.key)).sort((a, b) => place.get(a.key) - place.get(b.key));
	all.forEach((e, i) => {
		if (!place.has(e.key)) out.splice(i ? out.indexOf(all[i - 1]) + 1 : 0, 0, e);
	});
	return out.map(e => e.entry);
}

/** A copy of the document with the new values. It takes the changes of `diffFields`. */
export function applyFields (data, changes) {
	let out = data;
	const emptyValue = group => (ABSENT_WHEN_EMPTY.includes(group) ? undefined : null);
	const orders = [];
	// The entries of one group change together: a list with 500 items is not copied for each of them.
	const groups = new Map();
	for (const c of changes) {
		const f = parseField(c.field);
		if (!f) continue;
		if (f.kind === "order") orders.push([f.group.slice(6), c.value]);
		else if (f.kind === "whole") out = write(out, f.group, c.value ?? emptyValue(f.group));
		else groups.set(f.group, [...(groups.get(f.group) || []), {kind: f.kind, key: f.key, value: c.value ?? null}]);
	}
	for (const [group, list] of groups) {
		const kind = list[0].kind;
		if (group === "state.slotsUsed") {
			const slots = [...listOf(out, group)];
			while (slots.length < 9) slots.push(0);
			for (const c of list) slots[Number(c.key)] = c.value ?? 0;
			out = write(out, group, slots);
			continue;
		}
		const entries = entriesOf(out, group, kind);
		for (const c of list) {
			if (c.value === null) entries.delete(c.key);
			else entries.set(c.key, c.value);
		}
		out = write(out, group, kind === "map" ? Object.fromEntries(entries) : kind === "set" ? [...entries.keys()] : [...entries.values()]);
	}
	for (const [group, order] of orders) if (Array.isArray(order)) out = write(out, group, arrange(listOf(out, group), order));
	return out;
}

/** Throws when a value cannot be the value of its field. null is the value of a field that is not there. */
function checkValue ({kind, key}, value) {
	if (kind === "list" && value !== null && (!isObj(value) || value.id !== idOfKey(key))) {
		throw new FieldError("the entry does not have the id of its field");
	}
	if (kind === "set" && value !== null && value !== true) throw new FieldError("invalid value");
	const isOrder = () => Array.isArray(value) && value.length <= 1000 && value.every(k => typeof k === "string");
	if (kind === "order" && !isOrder()) throw new FieldError("invalid order");
}

/** The changes of a request, checked: known fields, a real age, and list entries with the id of their field. */
export function parseChanges (list) {
	if (!Array.isArray(list) || list.length > MAX_CHANGES) throw new FieldError("invalid list of changes");
	const seen = new Set();
	return list.map(c => {
		const f = isObj(c) ? parseField(c.field) : null;
		if (!f) throw new FieldError("unknown field");
		if (seen.has(c.field)) throw new FieldError("two changes of one field");
		seen.add(c.field);
		if (typeof c.age !== "number" || !Number.isFinite(c.age) || c.age < 0) throw new FieldError("invalid age");
		const value = c.value ?? null;
		checkValue(f, value);
		return {field: c.field, old: c.old ?? null, value, age: c.age};
	});
}

/**
 * Put the changes of one sender into a document. `times` has the last change of each field: [time, sender].
 *
 * For each field, the first rule that fits counts:
 * 1. The new value is already there. Nothing changes.
 * 2. The change is older than the last change of the field. The document keeps its value.
 * 3. The document takes the new value.
 *
 * A notice tells the sender about a value that got lost: {field, kept, lost, value}. With `kept`, the lost value is
 * the one of the sender. A sender does not get a notice about its own earlier value: the answer to that save can
 * have got lost on the way. `refused` counts the changes of rule 2: the screen of the sender still shows them.
 */
export function mergeChanges ({data, times = {}}, changes, {now, sender = null}) {
	const notices = [];
	const taken = [];
	let refused = 0;
	const nextTimes = new Map(Object.entries(times));
	const valueOf = fieldReader(data);
	for (const c of changes) {
		const order = c.field.startsWith("order:");
		const have = valueOf(c.field);
		if (sameValue(have, c.value)) continue;
		const last = nextTimes.get(c.field);
		const mine = Boolean(sender && last && last[1] === sender);
		const at = now - Math.min(c.age, now);
		const known = sameValue(have, c.old);
		if (!mine && ((last && at < last[0]) || (c.age > KEEP_MS && !known))) {
			refused++;
			if (!order) notices.push({field: c.field, kept: true, lost: c.value, value: have});
			continue;
		}
		if (!mine && !known && !order) notices.push({field: c.field, kept: false, lost: have, value: c.value});
		taken.push(c);
		nextTimes.set(c.field, [Math.max(at, mine ? last[0] : 0), sender]);
	}
	return {
		data: taken.length ? applyFields(data, taken) : data,
		times: taken.length ? tidyTimes(nextTimes, now) : times,
		taken: taken.map(c => c.field),
		refused,
		notices,
	};
}

/** The times after a change that did not come as a list of fields, such as a claim from the party treasury. */
export function stampChanges (times, prev, next, {now, sender = null}) {
	const out = new Map(Object.entries(times || {}));
	for (const c of diffFields(prev, next)) out.set(c.field, [now, sender]);
	return tidyTimes(out, now);
}

function tidyTimes (times, now) {
	const list = [...times].filter(([, [at]]) => now - at < KEEP_MS);
	if (list.length > MAX_TIMES) list.sort((a, b) => b[1][0] - a[1][0]).length = MAX_TIMES;
	return Object.fromEntries(list);
}
