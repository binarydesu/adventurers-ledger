// The items of a character with their entries of the data, and what the active ones give.
import {isBag} from "../bags.js";
import {getAnyItem} from "../data-index.js";
import {itemActive, itemLabel, resolveItem} from "../items.js";
import {DEFENSE_KINDS} from "../own-defenses.js";
import {itemSpellNumbers, parseAttachedSpells} from "../spell-list.js";

/** The reference to show for an entry that the data does not have. */
function missingRef (idx, entry) {
	// An item from a base item and a magic variant: the base item counts first.
	if (entry?.variant && entry.base) return getAnyItem(idx, entry.base) ? entry.variant : entry.base;
	return entry?.ref || entry?.base;
}

/** The items that the data has, as {entry, item, active, bag, container}. The others get a note. */
function inventoryRows ({char, idx}, notes) {
	const rows = [];
	for (const entry of Array.isArray(char.inventory) ? char.inventory : []) {
		const item = resolveItem(idx, entry);
		if (!item) {
			notes.add("warn.unknownItem", {ref: missingRef(idx, entry)});
			continue;
		}
		notes.addChecked(item);
		// An own item whose template is not in the data any more keeps what the form says. The text and the spells are gone.
		if (item.rules?.base && !getAnyItem(idx, item.rules.base)) notes.add("warn.unknownItem", {ref: item.rules.base});
		rows.push({entry, item, active: itemActive(entry, item), bag: isBag(entry, item), container: null});
	}
	// A reference counts only from something that is no bag to a bag. A bag changes nothing but the weight.
	const bagIds = new Set(rows.filter(row => row.bag).map(row => row.entry.id));
	for (const row of rows) if (!row.bag && bagIds.has(row.entry.container)) row.container = row.entry.container;
	return rows;
}

function defensesOf (item) {
	const valuesOf = kind => (Array.isArray(item[kind]) ? item[kind] : []).filter(value => typeof value === "string");
	return DEFENSE_KINDS.flatMap(kind => valuesOf(kind).map(value => ({kind, value})));
}

/**
 * - `rows`: {entry, item, active, bag, container}
 * - `active`: the items that count
 * - `attunedCount`
 * - `spells`: the spells of the active items, as {item, entryId, spells, ability, numbers}
 * - `defenses`: their resistances and immunities, as {kind, value}
 */
export function readInventory (rules, notes) {
	const rows = inventoryRows(rules, notes);
	const inUse = rows.filter(row => row.active);
	return {
		rows,
		active: inUse.map(row => row.item),
		attunedCount: rows.filter(({entry, item}) => entry.attuned && item.reqAttune).length,
		spells: inUse.filter(({item}) => item.attachedSpells).map(({entry, item}) => ({
			item: itemLabel(item),
			entryId: entry.id,
			numbers: itemSpellNumbers(item.entries),
			...parseAttachedSpells(item.attachedSpells),
		})),
		defenses: inUse.flatMap(({item}) => defensesOf(item)),
	};
}
