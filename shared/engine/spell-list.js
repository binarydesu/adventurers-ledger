// The rules of the Spells tab: casting times, the usage of a granted spell, the spells of items, the level groups
// of the boxes, and the spells that a character could prepare after a long rest. The results hold ids and
// numbers. The client turns them into text. The data is untrusted, so every field is checked.
import {ABILITIES, stripTags} from "../util.js";
import {chargeId} from "./charges.js";

// -------------------------------------------------------------------------------------------------
// Casting time

const ACTION_UNITS = new Set(["action", "bonus", "reaction"]);
const LONGER_UNITS = new Set(["round", "minute", "hour", "day"]);

/**
 * The casting times of a spell. `type` is "action", "bonus" or "reaction" for one such action, or the unit of a
 * longer time with its number. Every other form is "other". Some spells have two times.
 */
export function castingTimes (sp) {
	const out = [];
	for (const time of Array.isArray(sp?.time) ? sp.time : []) {
		const unit = time?.unit;
		if (typeof unit !== "string" || !unit) continue;
		const number = Number.isInteger(time.number) && time.number > 0 ? time.number : 1;
		if ((ACTION_UNITS.has(unit) && number === 1) || LONGER_UNITS.has(unit)) out.push({type: unit, number});
		else out.push({type: "other", number, unit: unit.slice(0, 20)});
		if (out.length === 3) break;
	}
	return out;
}

// -------------------------------------------------------------------------------------------------
// Usage

/** How a character uses a spell that a species, feat or feature gives. */
export function grantUsage ({kind, uses}) {
	if (kind === "prepared") return {id: "always"};
	if (uses?.will) return {id: "will"};
	if (uses?.ritual) return {id: "ritual"};
	if (uses?.per) {
		const count = uses.count || 1;
		if (uses.per === "daily") return {id: "longRest", count};
		if (uses.per === "rest") return {id: "shortRest", count};
		if (uses.per === "resource") return {id: "resource", count, resource: uses.resourceName || null};
		return {id: "per", count, per: String(uses.per).slice(0, 20)};
	}
	return {id: kind === "known" ? "known" : "innate"};
}

const ITEM_USES = new Map([["will", "will"], ["daily", "day"], ["rest", "shortRest"], ["charges", "charge"], ["limited", "uses"], ["ritual", "ritual"]]);
const COUNTED = new Set(["day", "shortRest", "charge", "uses"]);
const MAX_ITEM_SPELLS = 100;

/**
 * `attachedSpells` of an item. It is a list, or an object with the uses as its keys ("will", "daily", "charges",
 * ...). `ability` is the ability that the item names. Most items name none: they have a number of their own, or
 * their text says which ability counts. `castLevel` comes from the mark behind a name ("fireball#5").
 */
export function parseAttachedSpells (attached) {
	const spells = [];
	const add = (list, usage) => {
		for (const raw of list) {
			if (spells.length >= MAX_ITEM_SPELLS) return;
			if (typeof raw !== "string" || !raw || raw.length > 200) continue;
			const level = /#([1-9])(?=$|\|)/.exec(raw);
			spells.push({uid: raw.replace(/#[^|]*/g, ""), usage, castLevel: level ? Number(level[1]) : null});
		}
	};
	if (Array.isArray(attached)) add(attached, {id: "item"});
	if (!attached || typeof attached !== "object" || Array.isArray(attached)) return {ability: null, spells};
	for (const [key, value] of Object.entries(attached)) {
		if (key === "ability" || !value || typeof value !== "object") continue;
		const id = ITEM_USES.get(key) || "item";
		if (Array.isArray(value)) {
			add(value, {id: COUNTED.has(id) ? "item" : id});
			continue;
		}
		for (const [amount, list] of Object.entries(value)) {
			if (!Array.isArray(list)) continue;
			add(list, COUNTED.has(id) ? {id, count: parseInt(amount, 10) || 1} : {id});
		}
	}
	return {ability: ABILITIES.includes(attached.ability) ? attached.ability : null, spells};
}

// -------------------------------------------------------------------------------------------------
// The boxes of the Spells tab

/** The rows by spell level, as groups in the order of the levels. A spell that the data does not have has no row. */
function groupByLevel (rows, idx) {
	const levels = new Map();
	rows.forEach(row => {
		const sp = idx.spells.get(row.key);
		if (!sp) return;
		if (!levels.has(sp.level)) levels.set(sp.level, []);
		levels.get(sp.level).push({...row, level: sp.level, name: sp.name});
	});
	return [...levels].sort((a, b) => a[0] - b[0]).map(([level, list]) => {
		// The spells that the player chose come first, in their order. The granted ones follow by name.
		const chosen = list.filter(r => !r.from);
		const granted = list.filter(r => r.from).sort((a, b) => a.name.localeCompare(b.name) || a.from.name.localeCompare(b.from.name));
		return {level, rows: [...chosen, ...granted].map(({name, ...row}) => row)};
	});
}

const CHARGES = new Set(["charge", "charges"]);

/**
 * One row for each spell of one origin. Two usages of the same spell from the same origin (always prepared, and
 * once per long rest without a slot) are two notes of one row. Another ability or cast level is another row.
 * Equal items share a row. Its `charges` say which inventory entries can pay for the spell, and how much.
 */
function grantedRows (grants, box) {
	const rows = new Map();
	for (const g of grants) {
		const from = {type: g.origin?.type || "", name: g.origin?.name || ""};
		const castLevel = g.castLevel || null;
		const id = [g.key, from.type, from.name, g.ability || "", castLevel || ""].join("|");
		const usage = g.usage || grantUsage(g);
		let row = rows.get(id);
		if (!row) {
			// The numbers of a row show only when the head of the box does not give them.
			const differs = Boolean(g.ability) && (!box || g.ability !== box.ability || g.dc !== box.dc || g.attack !== box.attack);
			row = {id, key: g.key, from, usage: [], charges: [], castLevel, ability: g.ability, dc: g.dc, attack: g.attack, differs};
			rows.set(id, row);
		}
		for (const note of g.slots ? [usage, {id: "slots"}] : [usage]) if (!row.usage.some(u => JSON.stringify(u) === JSON.stringify(note))) row.usage.push(note);
		if (g.origin?.entryId && CHARGES.has(usage.id)) row.charges.push({id: chargeId(g.origin.entryId), count: usage.count || 1});
	}
	return [...rows.values()];
}

/**
 * The boxes of the Spells tab: one for each caster class, with its level groups. A row without `from` is a spell
 * that the player chose for the class. Every other spell has its origin. With exactly one caster class, the spells
 * from species, feats, items and other places are in its box. Otherwise `other` is a box for them.
 */
export function spellBoxes (result, idx) {
	const sc = result.sheet.spellcasting;
	const pools = new Map(result.pools.map(p => [p.id, p.value]));
	const outside = [...sc.other, ...sc.itemSpells];
	const single = sc.classes.length === 1;
	const boxes = sc.classes.map(block => {
		const id = suffix => pools.get(`spells:${block.classKey}:${suffix}`);
		const chosen = [...(id("cantrips") || []), ...(id("prepared") || id("known") || [])].map((key, i) => ({
			id: `chosen|${i}|${key}`, key, from: null, usage: [], castLevel: null, ability: block.ability, dc: block.dc, attack: block.attack, differs: false,
		}));
		const granted = grantedRows([...block.grants, ...(single ? outside : [])], block);
		const onSheet = new Set([...chosen, ...granted].map(r => r.key));
		const rituals = (block.ritual === "book" ? block.spellbook || [] : []).filter(key => !onSheet.has(key) && idx.spells.get(key)?.meta?.ritual).map(key => ({
			id: `book|${key}`, key, from: {type: "spellbook", name: ""}, usage: [{id: "ritual"}], castLevel: null, ability: block.ability, dc: block.dc, attack: block.attack, differs: false,
		}));
		return {block, groups: groupByLevel([...chosen, ...granted, ...rituals], idx)};
	});
	const groups = single ? [] : groupByLevel(grantedRows(outside, null), idx);
	return {boxes, other: groups.length ? {groups} : null};
}

// -------------------------------------------------------------------------------------------------
// Spells to prepare after a long rest

const ONE_PER_LONG_REST = /long rest[^.]{0,80}?\breplace one spell on your list\b/i;

/** The texts of the entries of a feature. */
function texts (node, out = [], depth = 0) {
	if (typeof node === "string") out.push(stripTags(node));
	else if (node && typeof node === "object" && depth < 8) for (const child of Object.values(node)) texts(child, out, depth + 1);
	return out;
}

const USES_SLOTS = /\b(?:using|use) (?:any )?spell slots you have\b|\bif you have spell slots\b[^.]*\byou can cast\b[^.]*\bwith them\b/i;

/**
 * Whether the text of a species or a feat lets the character cast its spells with spell slots too, after the free
 * use: "You can also cast the spell using any spell slots you have". The data has no field for this. The text counts
 * for every spell of the entry with a free use.
 */
export const allowsSlots = entries => texts(entries).some(text => USES_SLOTS.test(text));

/** The first entry or feature with this name, also one that is nested in the entries of a feature. */
function namedEntry (node, name, depth = 0) {
	if (!node || typeof node !== "object" || depth > 8) return null;
	if (node.name === name) return node;
	for (const child of Object.values(node)) {
		const found = namedEntry(child, name, depth + 1);
		if (found) return found;
	}
	return null;
}

/**
 * How a class casts rituals: "listed" (the spells that it has on its sheet), "book" (also every ritual in its
 * spellbook) or null. In 2024 every caster casts its prepared rituals. In 2014 the class needs the Ritual Casting
 * text. The data has no field for either, so the names of the features and their texts say it.
 */
export function ritualRule (ruleset, features) {
	if (ruleset === "2024") return namedEntry(features, "Ritual Adept") ? "book" : "listed";
	const text = namedEntry(features, "Ritual Casting");
	if (!text) return null;
	return /spellbook/i.test(texts(text.entries).join(" ")) ? "book" : "listed";
}

/**
 * Whether a caster changes its prepared spells on a long rest: "all" (as many as it likes), "one" (it replaces
 * one spell) or null. `src` is the class or subclass that casts, and `features` are its features. The data says
 * when a class can change, but only the text of a feature says that it is one spell.
 */
export function prepareRule (src, features) {
	if (!src?.preparedSpells && !src?.preparedSpellsProgression) return null;
	// The 2014 wizard has no field for the change. A class that prepares from a spellbook changes on a long rest.
	const longRest = src.preparedSpellsChange === "restLong" || (!src.preparedSpellsChange && Array.isArray(src.spellsKnownProgressionFixed));
	if (!longRest) return null;
	return (features || []).some(f => ONE_PER_LONG_REST.test(texts(f?.entries).join(" "))) ? "one" : "all";
}

/**
 * All spells that a class of the character could prepare after the next long rest: the class list up to the
 * highest level that it can prepare, or the spells of the spellbook, and the spells that are always prepared.
 * Cantrips are not prepared. null for a class that cannot change its spells on a long rest.
 */
export function preparableSpells (result, idx, classKey) {
	const sc = result.sheet.spellcasting;
	const block = sc.classes.find(b => b.classKey === classKey);
	if (!block?.prepareChange) return null;
	const pool = result.pools.find(p => p.id === `spells:${classKey}:prepared`);
	if (!pool) return null;
	const prepared = new Set(pool.value);
	const listed = new Set(pool.options.map(o => o.value));
	const always = new Map();
	for (const g of block.grants) if (g.kind === "prepared") always.set(g.key, g.origin?.name || block.className);
	// A species or feat can also keep a spell prepared. That counts for a spell of this list.
	for (const g of sc.other) if (g.kind === "prepared" && listed.has(g.key) && !always.has(g.key)) always.set(g.key, g.origin?.name || "");
	const rows = [...new Set([...listed, ...always.keys()])].map(key => {
		const sp = idx.spells.get(key);
		return sp?.level > 0 ? {key, level: sp.level, name: sp.name, prepared: prepared.has(key), always: always.has(key) ? always.get(key) : null} : null;
	}).filter(Boolean).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
	return {classKey, className: block.className, rule: block.prepareChange, maxLevel: block.maxLevel, limit: pool.limit, count: pool.value.length, fromBook: Boolean(block.book), rows, poolId: pool.id, value: pool.value};
}

/**
 * The character with one spell of a spellbook list prepared, or not any more. The builder shows the same choice.
 * null when the list does not allow it: an always prepared spell, a spell that is not on the list, or one more
 * spell than the limit.
 */
export function togglePrepared (char, book, key) {
	const row = book.rows.find(r => r.key === key);
	if (!row || row.always != null) return null;
	if (!row.prepared && book.value.length >= book.limit) return null;
	const value = row.prepared ? book.value.filter(k => k !== key) : [...book.value, key];
	return {...char, pools: {...char.pools, [book.poolId]: value}};
}
