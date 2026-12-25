// Packs and bundles: items that the data says hold other items ("packContents"), such as the Explorer's Pack or
// Arrows (20). Unpacking replaces one of them with its contents. The first container among them, such as the
// backpack, becomes the bag that holds the rest. The data is untrusted, so every field is checked.
import {parseUid} from "../util.js";
import {getAnyItem} from "./data-index.js";
import {resolveItem} from "./items.js";
import {isContainerItem, removeEntries} from "./bags.js";
import {chargeId} from "./counters.js";
import {newItemId} from "./item-id.js";

const MAX_PARTS = 60;
const MAX_QTY = 99999;
/** The most entries of an inventory, as in shared/character.js. */
const MAX_ENTRIES = 500;

const capital = text => text.charAt(0).toUpperCase() + text.slice(1);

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

/** The part that becomes the bag of the others: the first single container, or null. */
const holderOf = (idx, parts) => (parts.length > 1 ? parts.find(p => p.ref && p.qty === 1 && isContainerItem(getAnyItem(idx, p.ref))) || null : null);

/** Whether an unpacked item can join this stack: the same item, in the same place, with nothing of its own. */
function joins (entry, part, place, inventory, used) {
	return entry.ref === part.ref && (entry.container ?? null) === place && !entry.custom && !entry.variant && !entry.bag && !entry.spell && !entry.name && entry.weight === undefined && !entry.notes
		&& !inventory.some(x => x.container === entry.id) && !(used?.[chargeId(entry.id)] > 0);
}

/**
 * The character with one pack of an entry unpacked: its contents take its place. With a container among them, that
 * one becomes a bag with everything else inside. Without one, the contents join the stacks of the same item beside
 * the pack. null when the entry is no pack, or the inventory would get too long.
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
	const fresh = (part, container) => ({id: makeId(), ...(part.ref ? {ref: part.ref} : {custom: {name: part.name}}), qty: part.qty, equipped: false, attuned: false, notes: null, ...(container ? {container} : {})});
	const created = [];
	const holder = holderOf(idx, parts);
	if (holder) {
		// A bag never goes into a bag, so the new one stands on its own. The note of the pack stays with it.
		const bag = {...fresh(holder, null), notes: entry.notes ?? null};
		// A second container, such as a chest beside the backpack, cannot go into the bag. It stands beside it.
		const standsAlone = part => Boolean(part.ref) && isContainerItem(getAnyItem(idx, part.ref));
		const others = parts.filter(p => p !== holder);
		created.push(bag, ...others.filter(p => !standsAlone(p)).map(p => fresh(p, bag.id)), ...others.filter(standsAlone).map(p => fresh(p, null)));
	} else {
		const place = entry.container ?? null;
		for (const part of parts) {
			const i = part.ref ? next.findIndex(e => joins(e, part, place, next, char.state?.resourcesUsed)) : -1;
			if (i >= 0 && (next[i].qty ?? 1) + part.qty <= MAX_QTY) next[i] = {...next[i], qty: (next[i].qty ?? 1) + part.qty};
			else created.push(fresh(part, place));
		}
	}
	// The contents stand where the pack stood, or right after the packs that are left.
	next.splice(more ? at + 1 : at, 0, ...created);
	if (next.length > MAX_ENTRIES) return null;
	const out = {...char, inventory: next};
	// The builder replaces the starting equipment by these ids, so the contents of a starting pack count too.
	if (out.startingGear?.ids.includes(entryId)) out.startingGear = {...out.startingGear, ids: [...out.startingGear.ids, ...created.map(e => e.id)]};
	return out;
}
