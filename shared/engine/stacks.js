// Stacks of the inventory: split one entry into two, and combine equal entries in the same place.
// Nothing combines by itself, because a player can keep equal things apart for a reason.
// All functions return a new character. They never change what they get.
import {lc} from "../util.js";
import {moveEntry} from "./bags.js";
import {newItemId} from "./item-id.js";
import {MAX_ENTRIES, MAX_QTY} from "./packs.js";

const quantityOf = entry => entry.qty ?? 1;

/** The character with other starting equipment. The builder takes back exactly the entries with these ids. */
const withGear = (char, ids) => (char.startingGear ? {...char, startingGear: {...char.startingGear, ids}} : char);

/**
 * The character with `count` pieces of an entry in a stack of their own, right after it. `container` is the bag of the new
 * stack, or null for no bag. The first stack stays equipped and attuned and keeps its spent charges.
 * null when nothing would stay or go, or when the inventory is full.
 */
export function splitEntry (char, id, count, {container = null, makeId = newItemId} = {}) {
	const inventory = char.inventory || [];
	const at = inventory.findIndex(e => e.id === id);
	if (at < 0 || inventory.length >= MAX_ENTRIES) return null;
	const entry = inventory[at];
	const left = quantityOf(entry) - count;
	if (!Number.isInteger(count) || count < 1 || left < 1) return null;
	const part = {...entry, id: makeId(), qty: count, equipped: false, attuned: false};
	const both = [...inventory.slice(0, at), {...entry, qty: left}, part, ...inventory.slice(at + 1)];
	const next = {...char, inventory: moveEntry(both, part.id, container)};
	const ids = char.startingGear?.ids || [];
	return withGear(next, ids.includes(id) ? [...ids, part.id] : ids);
}

/** What an entry says about its thing. Two entries with the same text are the same thing. */
const thingOf = e => JSON.stringify([
	lc(e.ref || ""), lc(e.variant || ""), lc(e.base || ""), e.custom || null, e.name || null, e.weight ?? null, e.spell || null, e.notes || null,
]);

/** A bag has contents, a wand has its own charges, and attunement is for one item. They stay entries of their own. */
const canCombine = row => !row.bag && !row.attuned && !row.counterIds.length;

/**
 * The equal entries in the same place, as lists of ids with at least two. `rows` are the rows of the inventory from
 * `evaluate`, which know the place, the bags and the charges.
 */
export function equalStacks (inventory, rows) {
	const entries = new Map(inventory.map(e => [e.id, e]));
	const groups = new Map();
	for (const row of rows.filter(canCombine)) {
		const key = `${row.container || ""} ${thingOf(entries.get(row.id))}`;
		groups.set(key, [...(groups.get(key) || []), row.id]);
	}
	return [...groups.values()].filter(ids => ids.length > 1);
}

/**
 * The character with the entries `ids` as one stack, in the place of `id`. It is equipped when one of them was. A weapon that
 * shoots with one of them shoots with the stack. null when the quantity gets too high.
 */
export function combineEntries (char, id, ids) {
	const joined = new Set(ids);
	const parts = char.inventory.filter(e => joined.has(e.id));
	const qty = parts.reduce((sum, e) => sum + quantityOf(e), 0);
	if (!joined.has(id) || qty > MAX_QTY) return null;
	const equipped = parts.some(e => e.equipped);
	const inventory = char.inventory.filter(e => e.id === id || !joined.has(e.id))
		.map(e => (e.id === id ? {...e, qty, equipped} : e))
		.map(e => (joined.has(e.ammo) ? {...e, ammo: id} : e));
	// Starting equipment that joins something else is no longer only starting equipment. The builder must not take it back.
	const gear = char.startingGear?.ids || [];
	const isGear = ids.every(x => gear.includes(x));
	return withGear({...char, inventory}, gear.filter(x => !joined.has(x) || (isGear && x === id)));
}
