// The counters of a sheet and the field `system.uses` of Foundry items, in both directions. Export and import use the
// same rule for the item of a counter, so the file needs no own field for it. See docs/FOUNDRY.md.

import {chargeId, itemCharges, spentUses} from "../engine/counters.js";
import {lc} from "../util.js";

/** What Foundry does at a rest. It takes the first entry that fits, and at a long rest it also reads "sr". */
const RECOVERY = new Map([
	["short", [{period: "sr", type: "recoverAll"}]],
	["short1", [{period: "lr", type: "recoverAll"}, {period: "sr", type: "formula", formula: "1"}]],
	["long", [{period: "lr", type: "recoverAll"}]],
]);

/** The subtypes of a "feat" item that can have a counter of this origin. An own counter fits each subtype. */
const SUBTYPES = new Map([
	["class", ["class", "subclass"]], ["subclass", ["class", "subclass"]], ["optionalfeature", ["class", "subclass"]],
	["species", ["race"]], ["background", ["background"]], ["feat", ["feat"]],
]);

/** The feature that has the points of a class table column in the dnd5e system: class and column -> feature. */
const POINTS = new Map([
	["monk|ki points", "ki"], ["monk|focus points", "monk's focus"], ["sorcerer|sorcery points", "font of magic"],
]);

/** `system.uses` of an item for a counter. */
export function usesField (counter, spent) {
	const ofCounter = r => (r.formula && counter.atShortRest ? {...r, formula: String(counter.atShortRest)} : {...r});
	return {max: String(counter.max), spent, recovery: (RECOVERY.get(counter.recharge) || []).map(ofCounter)};
}

/** When Foundry gives charges back. It has no midnight, but it has a new day. */
const DAY_PERIODS = new Map([["dawn", "dawn"], ["dusk", "dusk"], ["midnight", "day"]]);

/**
 * The charges of an inventory entry as Foundry sees them, or null: {id, max, recharge, amount}. In Foundry an item has
 * its charges also without the attunement. The sheet shows no counter then, but the play state keeps the spent ones.
 */
export function entryCharges (entry, item) {
	const charges = itemCharges({...entry, attuned: true}, item);
	return charges && {id: chargeId(entry.id), ...charges};
}

/** `system.uses` of an inventory entry with charges. */
export function chargesField (charges, item, state) {
	const field = usesField(charges, spentUses(state, charges));
	const period = DAY_PERIODS.get(item.recharge);
	if (period) field.recovery = [{period, ...(charges.amount ? {type: "formula", formula: charges.amount} : {type: "recoverAll"})}];
	return field;
}

/** True when a feature has the name of a counter or of its origin. "Rages" of the class table is the counter of Rage. Points have their own table. */
function namesFeature (counter, feature) {
	const name = lc(counter.name).replace(/\s*\(.*\)$/, "");
	const origin = lc(counter.origin?.name);
	return feature === name || `${feature}s` === name || feature === `${name}s` || feature === origin
		|| (counter.origin?.type === "class" && feature === POINTS.get(`${origin}|${name}`));
}

/**
 * The class of a feature that two classes of a character can have. An item of the export has it in `flags`, and so has
 * an item of the import, which reads the flags of this app only. A file of another program does not have it.
 */
const classOf = ({flags, feature}) => feature?.classKey ?? flags?.classKey ?? flags?.["adventurers-ledger"]?.classKey ?? null;

/**
 * The item of each counter: [counter, item] pairs. An item gets one counter, the first of the sheet. A counter without
 * an item is left out, and so are charges and counters without a limit. `items` have {name, type, system} as Foundry
 * stores them. They can come from any file.
 */
export function placeCounters (counters, items) {
	const features = [];
	const spells = new Map(); // name -> spell item that takes no spell slot
	for (const item of items) {
		if (item.type === "feat") features.push({item, name: lc(item.name), subtype: item.system.type?.value, cls: classOf(item)});
		else if (item.type === "spell" && item.system.method === "innate" && !spells.has(lc(item.name))) spells.set(lc(item.name), item);
	}
	const taken = new Set();
	const out = [];
	for (const counter of counters) {
		const origin = counter.origin || {};
		if (counter.unlimited || origin.type === "item") continue;
		// Foundry spends a use of a spell item at each cast. A spell that the character also casts with slots gets none.
		const spell = origin.spell ? spells.get(lc(origin.spell).split("|")[0]) : null;
		const subtypes = SUBTYPES.get(origin.type);
		const hasClass = f => !f.cls || !origin.classKey || f.cls === origin.classKey;
		const hasSubtype = f => !subtypes || !f.subtype || subtypes.includes(f.subtype);
		const feature = () => features.find(f => !taken.has(f.item) && hasClass(f) && hasSubtype(f) && namesFeature(counter, f.name));
		const item = spell && !taken.has(spell) ? spell : feature()?.item;
		if (!item) continue;
		taken.add(item);
		out.push([counter, item]);
	}
	return out;
}
