// The inventory of an imported character: the items of the data that the actor names, and own items for all others.

import {at, htmlToText, int, own, text} from "./actor-file.js";
import {isBag, isContainerItem} from "../engine/bags.js";
import {newItemId} from "../engine/equipment.js";
import {readItemRules} from "../engine/item-rules.js";
import {resolveItem} from "../engine/items.js";
import {ITEM_DESCRIPTION_MAX, ITEM_NAME_MAX, ITEM_NOTE_MAX, cleanWeight} from "../engine/own-items.js";
import {lc} from "../util.js";

const CONTAINER_TYPES = new Set(["container", "backpack"]);
const INVENTORY_TYPES = new Set(["weapon", "equipment", "consumable", "tool", "loot", ...CONTAINER_TYPES]);
const MAX_ENTRIES = 500;

/** A natural weapon or the unarmed strike. The sheet makes these attacks from the features, so nobody carries them. */
const isOfBody = it => it.flags.attack === true || (it.type === "weapon" && at(it.system, "type", "value") === "natural");

/** The own name, weight and note of an item of the data, from an export of this app. */
function ownChanges ({name, weight, notes}) {
	const ownName = typeof name === "string" ? name.trim() : "";
	const ownWeight = typeof weight === "number" ? cleanWeight(weight) : null;
	return {
		...(ownName ? {name: ownName.slice(0, ITEM_NAME_MAX)} : {}),
		...(ownWeight === null ? {} : {weight: ownWeight}),
		...(typeof notes === "string" ? {notes: notes.slice(0, ITEM_NOTE_MAX)} : {}),
	};
}

/** What the flags of this app say about the item: the keys of the data and the own changes. Null without an item that the data has. */
function fromFlags (flags, idx) {
	const {variant, base, ref, spell} = flags;
	if (typeof variant === "string" && typeof base === "string") {
		const keys = {variant: variant.toLowerCase(), base: base.toLowerCase()};
		if (resolveItem(idx, keys)) return {...keys, ...ownChanges(flags)};
	}
	if (typeof ref !== "string" || !resolveItem(idx, {ref: ref.toLowerCase()})) return null;
	// The spell of a spell scroll. A value that names no spell of the data is left out.
	const isKnown = typeof spell === "string" && idx.spells.has(spell.toLowerCase());
	return {ref: ref.toLowerCase(), ...(isKnown ? {spell: spell.toLowerCase()} : {}), ...ownChanges(flags)};
}

function customItem ({name, system, flags}) {
	const weight = Number(at(system, "weight", "value"));
	// An export of this app has the own text apart, because the item also shows the text of its template.
	const description = flags.custom && typeof flags.description === "string"
		? flags.description.slice(0, ITEM_DESCRIPTION_MAX)
		: htmlToText(at(system, "description", "value"), ITEM_DESCRIPTION_MAX);
	const rules = flags.custom ? readItemRules(flags.rules) : null;
	return {custom: {
		name: name.slice(0, ITEM_NAME_MAX),
		description: description || null,
		weight: Number.isFinite(weight) ? cleanWeight(Math.max(0, Math.min(9999, weight))) : 0,
		...(rules ? {rules} : {}),
	}};
}

/**
 * Containers of Foundry become bags, and `system.container` puts an entry into one. Foundry allows a
 * container in a container. This app has one level, so a bag stays outside and keeps its own contents.
 */
function linkBags (inventory, sources, idx) {
	const bags = new Map(); // Foundry item id -> inventory id
	const out = inventory.map((entry, i) => {
		const item = resolveItem(idx, entry);
		const marked = CONTAINER_TYPES.has(sources[i].type) && !isContainerItem(item);
		const next = marked ? {...entry, bag: true} : entry;
		if (sources[i].id && isBag(next, item)) bags.set(sources[i].id, entry.id);
		return next;
	});
	const bagIds = new Set(bags.values());
	return out.map((entry, i) => {
		const parent = bags.get(text(own(sources[i].system, "container"), 40));
		return parent && !bagIds.has(entry.id) ? {...entry, container: parent} : entry;
	});
}

/**
 * {inventory, sources}. `sources` has the item of the actor for each entry, in the same order. `find` finds an item by
 * its name (importFoundryActor), and `report` takes the names that the data does not have.
 */
export function readInventory (items, {idx, find, report}) {
	const carried = items.filter(it => INVENTORY_TYPES.has(it.type) && !isOfBody(it));
	if (carried.length > MAX_ENTRIES) report.note("inventoryCut");
	const sources = carried.slice(0, MAX_ENTRIES);
	const whatIs = it => {
		if (it.flags.custom) return customItem(it);
		const flagged = fromFlags(it.flags, idx);
		if (flagged) return flagged;
		const ent = find(idx.baseitems, it) || find(idx.items, it);
		if (ent) return {ref: lc(`${ent.name}|${ent.source}`)};
		report.miss("item", it.name);
		return customItem(it);
	};
	const inventory = sources.map(it => ({
		id: newItemId(),
		qty: int(own(it.system, "quantity"), 0, 99999, 1),
		equipped: own(it.system, "equipped") === true,
		attuned: own(it.system, "attuned") === true || own(it.system, "attunement") === "attuned",
		notes: null,
		...whatIs(it),
	}));
	return {inventory: linkBags(inventory, sources, idx), sources};
}
