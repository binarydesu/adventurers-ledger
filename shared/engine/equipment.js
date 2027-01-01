// Starting equipment: turns 5etools `startingEquipment` (class / background) into selectable options
// and applies a selection to the character's inventory.

import {capital, parseUid, lc} from "../util.js";
import {getAnyItem} from "./data-index.js";
import {equipmentTypeOptions, isArmor, isShield, isWeapon} from "./items.js";
import {newItemId} from "./item-id.js";
import {removeEntries} from "./bags.js";
import {MAX_ENTRIES, unpackNew} from "./packs.js";
import {pay, walletCp} from "./shop.js";
import {ruleFor} from "./rule-differences.js";

/**
 * Normalise startingEquipment into "lines"; each line has options (A/B/C...), each option a list of grants.
 * grant: {ref, qty} | {equipmentTypes, qty} | {gold: cp} | {special: text}
 */
export function equipmentLines (startingEquipment) {
	const data = Array.isArray(startingEquipment) ? startingEquipment : startingEquipment?.defaultData;
	if (!Array.isArray(data)) return [];
	return data.map((line, i) => {
		const options = Object.entries(line).map(([label, grants]) => ({
			label: label === "_" ? null : label.toUpperCase(),
			grants: (Array.isArray(grants) ? grants : [grants]).map(normaliseGrant).filter(Boolean),
		}));
		return {id: i, options};
	});
}

function normaliseGrant (g) {
	if (typeof g === "string") return {ref: parseUid(g, "PHB").key, qty: 1};
	if (!g || typeof g !== "object") return null;
	if (g.item) return {ref: parseUid(g.item, "PHB").key, qty: Number(g.quantity) || 1, containsValue: g.containsValue || null};
	const types = [g.equipmentTypes ?? g.equipmentType].flat().filter(x => x && typeof x === "string");
	if (types.length) return {equipmentTypes: types, qty: Number(g.quantity) || 1};
	if (g.value != null) return {gold: Number(g.value) || 0};
	if (g.special) {
		const qty = Number(g.quantity) || 1;
		const ref = textItemRef(g.special);
		return ref ? {ref, qty, text: String(g.special)} : {special: capital(String(g.special).trim()), qty};
	}
	return null;
}

/** An item reference that stands as free text ("light crossbow|xphb"), as some data has it. Returns its key or null. */
export function textItemRef (text) {
	const value = String(text ?? "").trim();
	const parts = value.split("|");
	if (parts.length !== 2 || value.includes("{")) return null;
	const [name, source] = parts;
	if (!name || name.length > 80 || !source || source.length > 40 || source.includes(" ")) return null;
	return parseUid(value, "PHB").key;
}

/**
 * Own items whose name is such a reference become the item. The names of starting equipment that has only a text
 * ("oiled leather wading boots") get a capital letter. Returns `char` itself when there is nothing to repair.
 */
export function repairItemRefs (char, idx) {
	let changed = false;
	const starting = new Set(char?.startingGear?.ids);
	const named = entry => {
		const name = starting.has(entry.id) && entry.custom ? capital(entry.custom.name) : null;
		if (name === null || name === entry.custom.name) return entry;
		changed = true;
		return {...entry, custom: {...entry.custom, name}};
	};
	const inventory = (char?.inventory || []).map(entry => {
		if (!entry.custom || entry.custom.description || entry.custom.weight || entry.custom.rules) return named(entry);
		const ref = textItemRef(entry.custom.name);
		if (!ref || !getAnyItem(idx, ref)) return named(entry);
		changed = true;
		const {custom, ...rest} = entry;
		return {...rest, ref};
	});
	return changed ? {...char, inventory} : char;
}

/**
 * The items of an item group ("Druidic Focus|XPHB": sprig of mistletoe, wooden staff, yew wand) as
 * item keys. Returns null if the key is not an item group.
 */
export function itemGroupChoices (idx, ref) {
	const group = idx.itemGroups?.get(lc(ref));
	if (!group) return null;
	return (group.items || []).map(u => parseUid(u, group.source).key).filter(k => getAnyItem(idx, k));
}

/** Display name of an item reference: the item, an item group, or the name part of the key. */
export function itemRefName (idx, ref) {
	const it = getAnyItem(idx, ref) || idx.itemGroups?.get(lc(ref));
	if (it) return it.name;
	const name = String(ref || "").split("|")[0];
	return name.replace(/(^|[\s(-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
}

/** A readable fallback for an equipmentType id: "setGaming" becomes "Set gaming". */
export function humanizeEquipmentType (type) {
	const words = String(type ?? "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
	return words ? words[0].toUpperCase() + words.slice(1) : "";
}

/**
 * The items that the player can choose for a grant: of its types ("a martial weapon") or of its item group. `policy` has
 * the allowed sources for the types.
 */
export function grantChoices (idx, ruleset, grant, policy) {
	if (grant.equipmentTypes) return [...new Set(grant.equipmentTypes.flatMap(type => equipmentTypeOptions(idx, ruleset, type, policy)))].sort();
	return grant.ref && !getAnyItem(idx, grant.ref) ? itemGroupChoices(idx, grant.ref) || [] : [];
}

/**
 * What two sizes of one weapon share: everything but the name, the reload number and the price. Null for an item that is
 * no size: its name must end with its reload number, as in "Light Tommybow (3)".
 */
function reloadShape (item) {
	const suffix = ` (${item.reload})`;
	if (!Number.isInteger(item.reload) || !item.name.endsWith(suffix)) return null;
	const {name, reload, value, ...rest} = item;
	const shape = JSON.stringify(Object.keys(rest).sort().map(field => [field, rest[field]]));
	return {base: name.slice(0, -suffix.length), id: `${lc(name.slice(0, -suffix.length))}|${shape}`};
}

/**
 * The entries of a list of item keys, in the order of the keys. Some data has one weapon several times, once for each
 * reload number. Such items become one entry with several sizes, the smallest first: {name, sizes: [{key, reload}]}.
 */
export function mergeReloadSizes (idx, keys) {
	const entries = new Map();
	for (const key of keys) {
		const item = getAnyItem(idx, key);
		const shape = item ? reloadShape(item) : null;
		const id = shape?.id ?? key;
		if (!entries.has(id)) entries.set(id, {base: shape?.base, name: item?.name || key, sizes: []});
		entries.get(id).sizes.push({key, reload: item?.reload});
	}
	return [...entries.values()].map(({base, name, sizes}) => (sizes.length > 1
		? {name: base, sizes: sizes.sort((a, b) => a.reload - b.reload)}
		: {name, sizes}));
}

/**
 * The items that the character chose before as a tool proficiency, for the starting equipment of the same class or
 * background. The 2024 rules say "same as above", so the choice is `fixed`. In the 2014 rules it is only the first
 * proposal. `choices` and `type` ("class" or "background") are from `evaluate`. Returns
 * {"lineId:optionIndex:grantIndex": {item, fixed}}.
 */
export function toolPicks (idx, ruleset, source, choices, type) {
	const toolChoices = choices.filter(c => c.labelKey === "choice.tool" && c.origin?.type === type && !c.id.includes(":mc:"));
	// name of the tool -> key of the item
	const tools = new Map(toolChoices.flatMap(c => (c.value || []).map(name => [name, c.options?.find(o => o.value === name)?.itemKey])));
	const out = {};
	if (!tools.size) return out;
	const toolName = key => lc(getAnyItem(idx, key)?.name);
	for (const line of equipmentLines(source)) {
		line.options.forEach((option, oi) => option.grants.forEach((grant, gi) => {
			const own = grantChoices(idx, ruleset, grant).filter(key => tools.has(toolName(key)));
			if (!own.length) return;
			const isOneTool = new Set(own.map(toolName)).size === 1;
			const item = own.find(key => key === tools.get(toolName(key))) || own[0];
			out[`${line.id}:${oi}:${gi}`] = {item, fixed: ruleFor(ruleset, "startingToolIsFixed") && isOneTool};
		}));
	}
	return out;
}

export {newItemId};

/** True while a character with starting equipment has neither items nor money: nothing was added yet. */
export function equipmentMissing (char, idx) {
	if (!char || !idx) return false;
	const hasStart = idx.classes.get(char.levels?.[0]?.class)?.startingEquipment || idx.backgrounds.get(char.background?.key)?.startingEquipment;
	const money = Object.values(char.currency || {}).some(v => Number(v) > 0);
	return Boolean(hasStart) && !(char.inventory || []).length && !money;
}

/**
 * Put the starting equipment on a character. `parts` is a list of [startingEquipment, selection]. A second call
 * replaces the first one: it removes the items and takes back the money of the earlier call, and leaves
 * everything else. Returns {char}, or {error: "spent"} when part of that money is gone.
 */
export function replaceStartingEquipment (char, idx, parts, options) {
	const before = char.startingGear || {ids: [], cp: 0};
	const currency = pay(char.currency, before.cp);
	if (!currency) return {error: "spent"};
	const base = {...char, inventory: removeEntries(char.inventory || [], before.ids), currency};
	let next = base;
	for (const [equipment, selection] of parts) next = applyStartingEquipment(next, idx, equipment, selection, options);
	const own = new Set(base.inventory.map(e => e.id));
	// A pack such as the Explorer's Pack comes as its single items.
	const fresh = unpackNew(next.inventory.filter(e => !own.has(e.id)), idx, MAX_ENTRIES - base.inventory.length);
	next = {...next, inventory: [...base.inventory, ...fresh]};
	return {char: {...next, startingGear: {ids: fresh.map(e => e.id), cp: walletCp(next.currency) - walletCp(base.currency)}}};
}

const SPECIAL_NAME_MAX = 80;
/** A thing that the data has only as a text. A long text is cut for the name and stays complete in the description. */
function specialItem (text) {
	if (text.length <= SPECIAL_NAME_MAX) return {name: text, description: null};
	return {name: `${text.slice(0, SPECIAL_NAME_MAX - 3).trim()}...`, description: text.slice(0, 1900)};
}

/** What a grant puts into the inventory: {ref} for an item of the data, {custom} for another thing, or null for nothing. */
function grantedItem (idx, grant, pick) {
	if (grant.special) return {custom: specialItem(grant.special)};
	const ref = grant.equipmentTypes ? pick || null : grant.ref;
	if (!ref) return null;
	if (getAnyItem(idx, ref)) return {ref: lc(ref)};
	// An item group: the chosen item, or the first one of the group.
	const members = itemGroupChoices(idx, ref);
	if (members?.length) return {ref: lc(members.includes(pick) ? pick : members[0])};
	if (members) return {custom: {name: idx.itemGroups.get(lc(grant.ref)).name, description: null}};
	// A reference from a text field that finds no item stays as an own item with a readable name.
	return grant.text ? {custom: {name: itemRefName(idx, grant.ref), description: null}} : null;
}

/**
 * Apply chosen options to a character (returns a new character).
 * selection: {lines: {[lineId]: optionIndex}, picks: {"lineId:optionIndex:grantIndex": itemKey}}
 */
export function applyStartingEquipment (char, idx, startingEquipment, selection, {autoEquip = true} = {}) {
	const inventory = [...(char.inventory || [])];
	const currency = {cp: 0, sp: 0, ep: 0, gp: 0, pp: 0, ...(char.currency || {})};
	let coins = 0; // in copper pieces
	for (const line of equipmentLines(startingEquipment)) {
		const oi = line.options.length === 1 ? 0 : selection?.lines?.[line.id];
		(line.options[oi]?.grants || []).forEach((grant, gi) => {
			if (grant.gold) {
				coins += grant.gold;
				return;
			}
			const what = grantedItem(idx, grant, selection?.picks?.[`${line.id}:${oi}:${gi}`]);
			if (!what) return;
			inventory.push({id: newItemId(), ...what, qty: grant.qty || 1, equipped: false, attuned: false});
			if (what.ref && grant.containsValue) coins += Number(grant.containsValue) || 0;
		});
	}
	if (coins) {
		currency.gp += Math.floor(coins / 100);
		currency.sp += Math.floor((coins % 100) / 10);
		currency.cp += coins % 10;
	}
	return {...char, inventory: autoEquip ? autoEquipItems(inventory, idx) : inventory, currency};
}

/** Equip the best armor, a shield (if any) and weapons, if nothing of that kind is equipped yet. */
export function autoEquipItems (inventory, idx) {
	const inv = inventory.map(e => ({...e}));
	const resolve = e => (e.ref ? getAnyItem(idx, e.ref) : null);
	if (!inv.some(e => e.equipped && isArmor(resolve(e)))) {
		const armors = inv.filter(e => isArmor(resolve(e))).sort((a, b) => (Number(resolve(b).ac) || 0) - (Number(resolve(a).ac) || 0));
		if (armors[0]) armors[0].equipped = true;
	}
	if (!inv.some(e => e.equipped && isShield(resolve(e)))) {
		const sh = inv.find(e => isShield(resolve(e)));
		if (sh) sh.equipped = true;
	}
	if (!inv.some(e => e.equipped && isWeapon(resolve(e)))) inv.filter(e => isWeapon(resolve(e))).slice(0, 2).forEach(e => (e.equipped = true));
	return inv;
}
