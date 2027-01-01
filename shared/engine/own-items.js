// Own items, which no source has, with rules of their own if they do something (item-rules.js), and own changes to items
// of the data: a name, a note and a weight. The rule values of an item of the data stay as the data has them.

export const ITEM_NAME_MAX = 80;
/** The lengths that shared/character.js accepts: the description of an own item, and the note at another item. */
export const ITEM_DESCRIPTION_MAX = 2000;
export const ITEM_NOTE_MAX = 500;
const WEIGHT_MAX = 9999;

/** A weight with two decimals from 0 to 9999, or null. */
export function cleanWeight (value) {
	const n = Number(value);
	return Number.isFinite(n) && n >= 0 && n <= WEIGHT_MAX ? Math.round(n * 100) / 100 : null;
}

/**
 * A typed weight such as "0,5" or "12". Returns {value}, where null means "no weight of its own", or null for a text
 * that is no weight.
 */
export function parseWeightText (text) {
	const trimmed = String(text ?? "").trim().replace(",", ".");
	if (!trimmed) return {value: null};
	if (!/^(\d+(\.\d*)?|\.\d+)$/.test(trimmed)) return null;
	const value = cleanWeight(trimmed);
	return value === null ? null : {value};
}

/** A trimmed text up to a length, or null for an empty one. */
const textOf = (text, max) => text.trim().slice(0, max) || null;

/** A new own item. */
export function ownEntry ({name, text = "", weight = null, qty = 1, bag = false, rules = null}, id) {
	const custom = {
		name: name.trim().slice(0, ITEM_NAME_MAX),
		description: textOf(text, ITEM_DESCRIPTION_MAX),
		weight: weight ?? 0,
		...(rules ? {rules} : {}),
	};
	return {id, qty, equipped: false, attuned: false, notes: null, custom, ...(bag ? {bag: true} : {})};
}

/**
 * The entry with a new name, text and weight. For an item of the data, an empty name or weight gives back what the
 * data has, and the text is the note. For an own item, the text is its description and the name stays when it is
 * empty.
 */
export function editEntry (entry, {name, text, weight, rules = entry.custom?.rules}) {
	const label = String(name ?? "").trim().slice(0, ITEM_NAME_MAX);
	const words = String(text ?? "");
	if (entry.custom) {
		const {rules: _, ...rest} = entry.custom;
		const custom = {
			...rest,
			name: label || entry.custom.name,
			description: textOf(words, ITEM_DESCRIPTION_MAX),
			weight: weight ?? 0,
			...(rules ? {rules} : {}),
		};
		return {...entry, custom};
	}
	const {name: oldName, weight: oldWeight, ...rest} = entry;
	const own = {...(label ? {name: label} : {}), ...(weight == null ? {} : {weight})};
	return {...rest, notes: textOf(words, ITEM_NOTE_MAX), ...own};
}

/** Whether an entry has a name or a weight of its own, so that no other item can join it. */
export const isChanged = entry => Boolean(entry.name) || entry.weight !== undefined;

/** What the dialog of an item changes. */
const EDITED = ["name", "weight", "notes", "custom", "bag", "container"];

/**
 * The inventory without the changes of the dialog of the item `id`. `before` is the inventory as it was when the dialog
 * opened. What the dialog does not change stays, and so does the place of a thing that was moved in the meantime. A bag that
 * was no bag for a moment gets its things back.
 */
export function undoEdit (inventory, before, id) {
	const old = before.find(e => e.id === id);
	const packed = new Set(before.filter(e => e.container === id).map(e => e.id));
	return inventory.map(entry => {
		if (entry.id === id) {
			const rest = Object.fromEntries(Object.entries(entry).filter(([key]) => !EDITED.includes(key)));
			return {...rest, ...Object.fromEntries(EDITED.filter(key => Object.hasOwn(old, key)).map(key => [key, old[key]]))};
		}
		return packed.has(entry.id) && entry.container === undefined ? {...entry, container: id} : entry;
	});
}
