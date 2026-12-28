// The counters of a character: what the sheet shows under "Resources". A counter has an id, a maximum and a
// recharge: "short", "short1" (one use on a short rest, all on a long rest), "long", "day" or "none". The play state
// stores the spent uses under the id, so the form of an id must not change (docs/adr/0003-ids-of-counters.md).
// `buildCounters` gets plain values and never changes them. The data and the character are untrusted.
import {slug, stripTags} from "../util.js";
import {parseDice} from "../dice.js";
import {FEATURE_RESOURCES, RESOURCE_COLUMNS, SHARED_BY_CLASSES, TAKES_OWN_COUNTER, matchesRule} from "./curated.js";
import {itemLabel} from "./items.js";
import {textUses} from "./text-uses.js";

const lc = s => String(s ?? "").toLowerCase();

// -------------------------------------------------------------------------------------------------
// What a counter belongs to

const ITEM = "item:";
const OWN = "custom:";

/** The id of the charges of an inventory entry. The spent ones stay with the item when it moves into a bag. */
export const chargeId = entryId => `${ITEM}${entryId}`;

/**
 * What the counter with this id belongs to: {type: "item", id} for an inventory entry, {type: "custom", id} for an own
 * counter of the player, or null for a counter of the rules.
 */
export function counterOwner (counterId) {
	if (counterId.startsWith(ITEM)) return {type: "item", id: counterId.slice(ITEM.length)};
	if (counterId.startsWith(OWN)) return {type: "custom", id: counterId.slice(OWN.length)};
	return null;
}

// -------------------------------------------------------------------------------------------------
// Charges of items

/** When the data says that an item gets charges back. Dawn, dusk and midnight come once a day. */
const RECHARGE = new Map([["dawn", "day"], ["dusk", "day"], ["midnight", "day"], ["restShort", "short"], ["restLong", "long"]]);

/** What an item gets back: a number as text, a dice expression, or null for all charges. */
export function rechargeAmount (raw) {
	if (raw == null) return null;
	const text = stripTags(String(raw)).replace(/\s+/g, "").toLowerCase();
	if (/^\d{1,3}$/.test(text)) return text;
	if (!/d/.test(text)) return null;
	try {
		parseDice(text);
		return text;
	} catch {
		return null;
	}
}

/**
 * The charges of an inventory entry: {max, recharge, amount}, or null. An item that needs attunement has them only
 * while it is attuned. `recharge` is "day", "short", "long" or "none" (the player counts them back).
 */
export function itemCharges (entry, item) {
	const max = item?.charges;
	if (!Number.isInteger(max) || max < 1 || max > 999) return null;
	if (item.reqAttune && !entry?.attuned) return null;
	if (!(Number(entry?.qty ?? 1) > 0)) return null;
	const recharge = RECHARGE.get(item.recharge) || "none";
	return {max, recharge, amount: recharge === "day" ? rechargeAmount(item.rechargeAmount) : null};
}

// -------------------------------------------------------------------------------------------------
// Free uses of granted spells

const originOf = g => `${g.origin?.type ?? ""}|${g.origin?.name ?? ""}`;
const spellId = key => `res:spell:${slug(key)}`;
/** How many spells the name of a counter for a list has. The play state and the favorites store ids up to a length. */
const [LIST_NAMES, MAX_ID] = [4, 180];

/**
 * The counters of granted spells with limited free uses: {id, name, grants}. "resource" spells cost points of another
 * counter. Grants with the same `useList` share their uses. An origin has one counter for a spell. The first origin of a
 * spell keeps the id without the origin (docs/adr/0003-ids-of-counters.md).
 */
function freeUseGroups (granted) {
	const groups = [];
	const bySpell = new Map(); // origin and spell -> group
	const byList = new Map();
	for (const g of granted) {
		if (g.kind !== "innate" || !g.uses?.per || g.uses.per === "resource") continue;
		const origin = originOf(g);
		let group = bySpell.get(`${origin}|${g.key}`) || (g.useList && byList.get(`${origin}|${g.useList}`));
		if (!group) {
			group = {origin, grants: [], spells: new Map()};
			groups.push(group);
			if (g.useList) byList.set(`${origin}|${g.useList}`, group);
		}
		bySpell.set(`${origin}|${g.key}`, group);
		group.grants.push(g);
		group.spells.set(spellId(g.key), `${g.name}`);
	}
	const origins = new Map(); // name of a spell -> the origins that have a counter for it
	for (const {origin, spells} of groups) for (const name of spells.values()) origins.set(lc(name), (origins.get(lc(name)) || new Set()).add(origin));
	const taken = new Set();
	const had = new Set(); // the spells of the groups before
	for (const group of groups) {
		const [first] = group.grants;
		const own = spellId(first.key);
		const id = had.has(own) ? `${own}:${slug(first.origin?.type)}:${slug(first.origin?.name)}`.slice(0, MAX_ID) : own;
		group.id = id;
		for (let n = 2; taken.has(group.id); ++n) group.id = `${id}:${n}`;
		taken.add(group.id);
		for (const spell of group.spells.keys()) had.add(spell);
		// Two counters with a spell of the same name also have the name of the origin.
		const names = [...new Set(group.spells.values())];
		const twice = names.some(name => origins.get(lc(name)).size > 1);
		const list = names.length > LIST_NAMES ? [...names.slice(0, LIST_NAMES), "…"] : names;
		group.name = `${list.join(" / ")}${twice && first.origin?.name ? ` (${first.origin.name})` : ""}`;
	}
	return groups;
}

/** The counter that pays for the free uses of a granted spell: grant -> id. */
export const freeUseCounters = granted => new Map(freeUseGroups(granted).flatMap(({id, grants}) => grants.map(g => [g, id])));

// -------------------------------------------------------------------------------------------------
// The list

const OWN_RECHARGES = ["short", "long", "short1", "none"];

/** The maximum of an own counter: a whole number from 1 to 999. */
function ownMax (raw) {
	const n = Math.trunc(Number(raw));
	return Number.isFinite(n) ? Math.max(1, Math.min(999, n)) : 1;
}

/**
 * The counters of a character, in the order of the sheet: {id, name, max, recharge, origin}. A counter without a limit
 * has `unlimited` and the maximum 0. Charges can have `amount`, what a new day gives back.
 * `classes` are {key, level, cls, subclass} with the entries of the data, and `features` are {name, origin, cls,
 * classKey, entries}, as `matchesRule` reads them. A class feature without a rule can have its uses in the text of
 * `entries`. The part of a feature for one option of a Mode has its own name, and `of` and `part` say where it stands.
 * `granted` are the spells from features, `inventory` has {entry, item}, and
 * `own` are the counters that the player added. One with a name in TAKES_OWN_COUNTER is no counter of its own: the
 * counter of the rules has its id.
 */
export function buildCounters ({ruleset, classes = [], features = [], granted = [], inventory = [], own = [], mod, pb, totalLevel}) {
	const out = [];
	const seen = new Set();
	const mine = own.filter(r => r && r.id && r.name);
	const taken = new Set(); // the own counters that a counter of the rules stands for
	// With an `owner` (a class), a name counts once: a feature adds nothing to a column of the class table.
	const add = (id, name, max, recharge, origin, owner = "") => {
		const nameKey = `${lc(name)}|${owner}`;
		if (!max || seen.has(id) || (owner && seen.has(nameKey))) return;
		seen.add(id);
		if (owner) seen.add(nameKey);
		// Another class can have this counter already. Then the first one keeps its id, and the higher number counts.
		const shared = owner && SHARED_BY_CLASSES[ruleset]?.includes(lc(name)) ? out.find(r => lc(r.name) === lc(name)) : null;
		const old = TAKES_OWN_COUNTER.has(lc(name)) && mine.find(r => !taken.has(r) && lc(r.name).trim() === lc(name));
		if (old) taken.add(old);
		if (!shared) out.push({id: old ? `${OWN}${old.id}` : id, name, max, recharge, origin});
		else if (!shared.unlimited && max > shared.max) Object.assign(shared, {max, recharge});
	};
	// Class table columns
	for (const {key, level, cls, subclass} of classes) {
		for (const g of [...(cls.classTableGroups || []), ...(subclass?.subclassTableGroups || [])]) {
			(g.colLabels || []).forEach((label, ci) => {
				const name = stripTags(label);
				const def = RESOURCE_COLUMNS[lc(name)];
				if (!def) return;
				const cell = (g.rows || g.rowsSpellProgression || [])[level - 1]?.[ci];
				const text = typeof cell === "string" ? cell : typeof cell?.value === "string" ? cell.value : "";
				const recharge = typeof def.recharge === "object" ? def.recharge[ruleset] : def.recharge;
				const id = `res:${key}:${slug(name)}`;
				const origin = {type: "class", name: cls.name, classKey: key};
				if (/unlimited/i.test(text)) {
					out.push({id, name, max: 0, unlimited: true, recharge, origin});
					seen.add(`${lc(name)}|${key}`);
					return;
				}
				const n = typeof cell === "number" ? cell : typeof cell === "string" ? parseInt(cell, 10) : cell?.value;
				if (!Number.isFinite(n) || n <= 0) return;
				add(id, name, n, recharge, origin, key);
			});
		}
	}
	const free = freeUseGroups(granted);
	const attuned = inventory.some(({entry, item}) => entry?.attuned && item?.reqAttune);
	// Features
	const levels = new Map(classes.map(c => [c.key, c.level]));
	const texts = textUses(features.filter(n => n.origin === "class" && n.classKey));
	for (const n of features) {
		const rule = FEATURE_RESOURCES.find(r => matchesRule(r, {name: n.name, cls: n.cls, ruleset, origin: n.origin}));
		if (!rule) {
			const text = texts.get(n);
			// "Rages" of the class table is the counter of Rage. A free spell with uses in the data has a counter below.
			if (!text || seen.has(`${lc(n.name)}s|${n.classKey}`) || free.some(({grants}) => grants.some(g => g.origin?.classKey === n.classKey && text.spells.has(lc(g.name))))) continue;
			const max = text.count || (text.pb ? pb : Math.max(text.min, mod[text.ability] || 0));
			const part = text.part || n.part;
			add(`res:${slug(n.name)}:${n.classKey}`, text.part ? `${n.name}: ${text.part}` : n.name, max, text.recharge, {type: n.origin, name: n.of || n.name, ...(part ? {part} : {}), classKey: n.classKey}, n.classKey);
			continue;
		}
		const level = n.classKey ? levels.get(n.classKey) || 0 : totalLevel;
		const name = rule.label || rule.feature;
		const recharge = typeof rule.recharge === "function" ? rule.recharge(level, {classKey: n.classKey, attuned}) : rule.recharge;
		add(`res:${slug(name)}:${n.classKey || n.origin}`, name, rule.uses(level, {mod, pb, totalLevel}), recharge, {type: n.origin, name: n.name, ...(n.classKey ? {classKey: n.classKey} : {})}, n.classKey || "");
	}
	// Free spells with limited uses
	for (const {id, name, grants: [g]} of free) {
		add(id, name, g.uses.count || 1, g.uses.per === "rest" ? "short" : "long", {type: g.origin?.type, name: g.origin?.name, ...(g.origin?.classKey ? {classKey: g.origin.classKey} : {}), spell: g.key});
	}
	// Charges of items. Two items of one name get a number, like two bags.
	const charged = inventory.map(({entry, item}) => ({entry, label: itemLabel(item), charges: itemCharges(entry, item)})).filter(i => i.charges);
	for (const i of charged) {
		const same = charged.filter(x => x.label === i.label);
		const name = same.length > 1 ? `${i.label} (${same.indexOf(i) + 1})` : i.label;
		const {max, recharge, amount} = i.charges;
		out.push({id: chargeId(i.entry.id), name, max, recharge, ...(amount ? {amount} : {}), origin: {type: "item", name: i.label, entryId: i.entry.id}});
	}
	// Own counters of the player
	for (const r of mine) {
		if (!taken.has(r)) add(`${OWN}${r.id}`, String(r.name).slice(0, 60), ownMax(r.max), OWN_RECHARGES.includes(r.recharge) ? r.recharge : "long", {type: "custom"});
	}
	return out;
}

// -------------------------------------------------------------------------------------------------
// Search by name

/**
 * The counters that a name of the rules means, in the order of the sheet. "Rage" means "Rages", and "Lay on Hands" means
 * "Lay on Hands (pool)". The name of the feature that a counter comes from counts too, but a counter for one part of
 * a feature has only the name of this part. The charges of an item never match. With `part`, a part of the name is enough when no counter fits: the spells say "Ki" for "Ki Points".
 */
export function countersNamed (counters, name, {part = false} = {}) {
	const wanted = lc(name);
	if (!wanted) return [];
	const own = counters.filter(c => c.origin?.type !== "item");
	const found = own.filter(c => {
		if (c.origin?.part) return lc(c.origin.part) === wanted;
		const plain = lc(c.name).replace(/\s*\(.*\)$/, "");
		return plain === wanted || plain === `${wanted}s` || lc(c.origin?.name) === wanted;
	});
	return found.length || !part ? found : own.filter(c => lc(c.name).includes(wanted));
}

// -------------------------------------------------------------------------------------------------
// Spent uses
//
// The play state can have more spent than there is, for example when the character lost levels. Then no use is left.
// The stored number stays until something changes the counter, and then it goes down to the maximum first.
// The functions that change a play state change the one that they get, like `setConcentration`.

/** The spent uses of a counter, never more than it has. A counter without a limit spends nothing. */
export function spentUses (state, counter) {
	return counter.unlimited ? 0 : Math.min(counter.max, Math.max(0, Math.trunc(Number(state?.resourcesUsed?.[counter.id])) || 0));
}

/** How many uses of a counter are left. */
export const usesLeft = (state, counter) => counter.max - spentUses(state, counter);

/** Set the spent uses of a counter, within its limits. */
export function setSpent (state, counter, spent) {
	if (!counter.unlimited) state.resourcesUsed[counter.id] = Math.min(counter.max, Math.max(0, spent));
}

/** Spend uses of a counter. */
export const spendUses = (state, counter, count = 1) => setSpent(state, counter, spentUses(state, counter) + count);

/** The recharge kinds that a rest gives back. */
const REST_RECHARGE = {short: ["short", "short1"], long: ["short", "short1", "long"]};

/** What a "short" or "long" rest gives back. */
export function restCounters (state, counters, kind) {
	for (const c of counters) {
		if (!REST_RECHARGE[kind].includes(c.recharge) || !spentUses(state, c)) continue;
		setSpent(state, c, c.recharge === "short1" && kind === "short" ? spentUses(state, c) - 1 : 0);
	}
}

/** The charges of several new days as one amount: "1d6+1" gives "7d6+7" for seven days. */
const ofDays = (amount, days) => amount.replace(/(\d*)(d\d+)|\d+/g, (number, count, die) => (die ? `${(count || 1) * days}${die}` : `${number * days}`));

/** The counters that get a rolled number of charges back with a new day. Only those with spent charges are in the list. */
export const dayRolls = (state, counters) => counters.filter(c => c.recharge === "day" && /d/.test(c.amount || "") && spentUses(state, c) > 0);

/** What the player rolls for the charges of such a counter after this number of new days. */
export const dayAmount = (counter, days = 1) => (days > 1 ? ofDays(counter.amount, days) : counter.amount);

/** A new day gives back all charges, a fixed number of them, or the number that was rolled: `regained`, counter id -> number. `days` is the number of new days. */
export function newDayCounters (state, counters, regained = {}, days = 1) {
	for (const c of counters) {
		const spent = spentUses(state, c);
		if (c.recharge !== "day" || !spent) continue;
		const back = !c.amount ? spent : /^\d+$/.test(c.amount) ? Number(c.amount) * days : Math.max(0, regained[c.id] || 0);
		setSpent(state, c, spent - back);
	}
}

// The spent charges of an item move with it. These three read and write the stored number, without a maximum.

export const spentCharges = (state, entryId) => state?.resourcesUsed?.[chargeId(entryId)] || 0;

/** The play state with these spent charges of an inventory entry. The input stays as it is. */
export const withCharges = (state, entryId, spent) => ({...state, resourcesUsed: {...state?.resourcesUsed, [chargeId(entryId)]: spent}});

/** The play state without the spent charges of these inventory entries. The input stays as it is. */
export function withoutCharges (state, entryIds) {
	if (!state?.resourcesUsed) return state;
	const resourcesUsed = {...state.resourcesUsed};
	for (const id of entryIds) delete resourcesUsed[chargeId(id)];
	return {...state, resourcesUsed};
}
