// Packs and bundles: items that the data says hold other items ("packContents"), such as the Explorer's Pack or
// Arrows (20). Unpacking replaces one of them with its contents, each as an entry of its own. New equipment comes unpacked.
// The data is untrusted, so every field is checked.
import {capital, parseUid} from "../util.js";
import {getAnyItem} from "./data-index.js";
import {itemTypeCode, resolveItem} from "./items.js";
import {isContainerItem, removeEntries} from "./bags.js";
import {AMMO_TYPES} from "./consumables.js";
import {spentCharges} from "./counters.js";
import {newItemId} from "./item-id.js";

const MAX_PARTS = 60;
const MAX_QTY = 99999;
/** The most entries of an inventory, as in shared/character.js. */
export const MAX_ENTRIES = 500;

/**
 * What a pack holds: {ref, qty} for an item of the data, {name, qty} for the rest. null for an item that does not
 * unpack. A magic item such as a deck of cards lists what it is made of, but nobody unpacks it.
 */
export function packParts (idx, item) {
	if (!Array.isArray(item?.packContents) || (item.rarity && item.rarity !== "none")) return null;
	const parts = [];
	for (const raw of item.packContents.slice(0, MAX_PARTS)) {
		const qty = Number.isInteger(raw?.quantity) && raw.quantity > 0 ? Math.min(raw.quantity, MAX_QTY) : 1;
		const uid = typeof raw === "string" ? raw : typeof raw?.item === "string" ? raw.item : null;
		if (uid) {
			const {name, key} = parseUid(uid, item.source || "PHB");
			if (!name) continue;
			// An item that the data does not have, or that is blocked, still goes into the inventory, by its name.
			parts.push(getAnyItem(idx, key) ? {ref: key, qty} : {name: capital(name).slice(0, 80), qty});
		} else if (typeof raw?.special === "string" && raw.special.trim()) {
			parts.push({name: capital(raw.special.trim()).slice(0, 80), qty});
		}
	}
	return parts.length ? parts : null;
}

/** Whether an unpacked item can join this stack: the same item, in the same place, with nothing of its own. */
function joins (entry, part, place, inventory, state) {
	return entry.ref === part.ref && (entry.container ?? null) === place && !entry.custom && !entry.variant && !entry.bag && !entry.spell && !entry.name && entry.weight === undefined && !entry.notes
		&& !inventory.some(x => x.container === entry.id) && !spentCharges(state, entry.id);
}

/**
 * The character with one pack of an entry unpacked: its contents take its place, each as an entry of its own beside the
 * others. They join the stacks of the same item in the same place. A container such as the backpack comes empty, and it
 * keeps the note of the pack. null when the entry is no pack, or the inventory would get too long.
 */
export function unpackEntry (char, idx, entryId, makeId = newItemId) {
	const inventory = char.inventory || [];
	const at = inventory.findIndex(e => e.id === entryId);
	const entry = inventory[at];
	if (!entry || entry.custom || !((entry.qty ?? 1) > 0)) return null;
	const parts = packParts(idx, resolveItem(idx, entry));
	if (!parts) return null;
	const more = (entry.qty ?? 1) > 1;
	const next = more ? inventory.map(e => (e.id === entryId ? {...e, qty: e.qty - 1} : e)) : removeEntries(inventory, [entryId]);
	const created = [];
	// Starting equipment and other things stay apart, so that the builder can take back exactly what it gave.
	const starting = new Set(char.startingGear?.ids);
	const sameOrigin = e => starting.has(e.id) === starting.has(entryId);
	let note = entry.notes ?? null;
	for (const part of parts) {
		const isBag = Boolean(part.ref) && isContainerItem(getAnyItem(idx, part.ref));
		// A bag never goes into a bag, so it stands beside the one that held the pack.
		const place = isBag ? null : entry.container ?? null;
		const i = part.ref && !isBag ? next.findIndex(e => sameOrigin(e) && joins(e, part, place, next, char.state)) : -1;
		if (i >= 0 && (next[i].qty ?? 1) + part.qty <= MAX_QTY) {
			next[i] = {...next[i], qty: (next[i].qty ?? 1) + part.qty};
			continue;
		}
		created.push({id: makeId(), ...(part.ref ? {ref: part.ref} : {custom: {name: part.name}}), qty: part.qty, equipped: false, attuned: false, notes: isBag ? note : null, ...(place ? {container: place} : {})});
		if (isBag) note = null;
	}
	// The contents stand where the pack stood, or right after the packs that are left.
	next.splice(more ? at + 1 : at, 0, ...created);
	if (next.length > MAX_ENTRIES) return null;
	const out = {...char, inventory: next};
	// The builder replaces the starting equipment by these ids, so the contents of a starting pack count too.
	if (out.startingGear?.ids.includes(entryId)) out.startingGear = {...out.startingGear, ids: [...out.startingGear.ids, ...created.map(e => e.id)]};
	return out;
}

/** Whether new equipment comes unpacked: a pack with several things, or a bundle of ammunition. A bag of 1,000 ball bearings stays one thing. */
const comesUnpacked = (item, parts) => parts.length > 1 || AMMO_TYPES.has(itemTypeCode(item));

/**
 * The entries that come new into an inventory, with their packs unpacked. The contents join only each other, never what
 * the character has already. A pack stays whole when there is no room for its contents.
 */
export function unpackNew (entries, idx, room = MAX_ENTRIES, makeId = newItemId) {
	let char = {inventory: entries};
	for (const {id, qty} of entries) {
		const item = resolveItem(idx, char.inventory.find(e => e.id === id));
		const parts = packParts(idx, item);
		if (!parts || !comesUnpacked(item, parts)) continue;
		for (let n = Math.min(qty ?? 1, 100); n > 0; n--) {
			const next = unpackEntry(char, idx, id, makeId);
			if (!next || next.inventory.length > room) break;
			char = next;
		}
	}
	return char.inventory;
}
