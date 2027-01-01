// Packs and bundles: items that the data says hold other items ("packContents"), such as the Explorer's Pack or
// Arrows (20). Unpacking replaces one of them with its contents, each as an entry of its own. New equipment comes unpacked.
// Only a pack from the shop stays whole, as the thing that the player paid for. The sheet has a button that unpacks it.
// The data is untrusted, so every field is checked.
import {capital, parseUid} from "../util.js";
import {getAnyItem} from "./data-index.js";
import {resolveItem} from "./items.js";
import {isContainerItem, removeEntries} from "./bags.js";
import {spentCharges} from "./counters.js";
import {newItemId} from "./item-id.js";

const MAX_PARTS = 60;
/** The highest quantity of an entry, as in shared/character.js. */
export const MAX_QTY = 99999;
/** The most entries of an inventory, as in shared/character.js. */
export const MAX_ENTRIES = 500;

/**
 * What a pack holds: {ref, qty} for an item of the data, {name, qty} for the rest. null for an item that does not
 * unpack. A magic item such as a deck of cards lists what it is made of, but nobody unpacks it. The data marks a bag of
 * 1,000 ball bearings and the like: it is one thing too.
 */
export function packParts (idx, item) {
	if (!Array.isArray(item?.packContents) || item.atomicPackContents || (item.rarity && item.rarity !== "none")) return null;
	const parts = [];
	for (const raw of item.packContents.slice(0, MAX_PARTS)) {
		const qty = Number.isInteger(raw?.quantity) && raw.quantity > 0 ? Math.min(raw.quantity, MAX_QTY) : 1;
		const uid = [raw, raw?.item].find(x => typeof x === "string");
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

const OWN_FIELDS = ["custom", "variant", "bag", "spell", "name", "notes"];
/** Whether an unpacked item can join this stack: the same item, in the same place, with nothing of its own. */
function joins (entry, part, place, inventory, state) {
	if (entry.ref !== part.ref || (entry.container ?? null) !== place) return false;
	if (OWN_FIELDS.some(field => entry[field]) || entry.weight !== undefined) return false;
	return !inventory.some(x => x.container === entry.id) && !spentCharges(state, entry.id);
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
		const what = part.ref ? {ref: part.ref} : {custom: {name: part.name}};
		const where = place ? {container: place} : {};
		created.push({id: makeId(), ...what, qty: part.qty, equipped: false, attuned: false, notes: isBag ? note : null, ...where});
		if (isBag) note = null;
	}
	// The contents stand where the pack stood, or right after the packs that are left.
	next.splice(more ? at + 1 : at, 0, ...created);
	if (next.length > MAX_ENTRIES) return null;
	const out = {...char, inventory: next};
	// The builder replaces the starting equipment by these ids, so the contents of a starting pack count too.
	const gear = out.startingGear;
	if (gear?.ids.includes(entryId)) out.startingGear = {...gear, ids: [...gear.ids, ...created.map(e => e.id)]};
	return out;
}

/**
 * The character with up to `count` packs of a new entry unpacked. When there is no room for the contents, the pack stays
 * whole. The same `char` when nothing unpacks.
 */
export function unpackSome (char, idx, entryId, count, {room = MAX_ENTRIES, makeId = newItemId} = {}) {
	for (let n = Math.min(count, 100); n > 0; n--) {
		const next = unpackEntry(char, idx, entryId, makeId);
		if (!next || next.inventory.length > room) break;
		char = next;
	}
	return char;
}

/**
 * After a claim from the treasury: `before` and `after` are the character before and after it. The packs that came are
 * unpacked, and the ones that were there stay. A pack with a name of its own stays whole. The same `after` when no pack came.
 */
export function unpackClaimed (before, after, idx) {
	const had = new Map((before.inventory || []).map(e => [e.id, e.qty ?? 1]));
	let char = after;
	for (const e of after.inventory || []) if (e.ref && !e.name) char = unpackSome(char, idx, e.id, (e.qty ?? 1) - (had.get(e.id) || 0));
	return char;
}

/** Whether an entry of the treasury is a pack, or a bag with one. */
export const hasPack = (idx, entry) => [entry, ...(entry.contents || [])].some(e => e.key && packParts(idx, getAnyItem(idx, e.key)));

/**
 * The entries that come new into an inventory, with their packs unpacked. The contents join only each other, never what
 * the character has already. A pack stays whole when there is no room for its contents.
 */
export function unpackNew (entries, idx, room = MAX_ENTRIES, makeId = newItemId) {
	let char = {inventory: entries};
	for (const {id, qty} of entries) char = unpackSome(char, idx, id, qty ?? 1, {room, makeId});
	return char.inventory;
}
