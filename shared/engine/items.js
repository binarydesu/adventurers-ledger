// Inventory item resolution (base items, magic items, magic variants) and helpers.

import {getAnyItem} from "./data-index.js";
import {entKey, DMG_TYPE_CODES, stripTags, lc} from "../util.js";
import {ITEM_NAME_MAX, cleanWeight} from "./own-items.js";
import {named} from "./parts.js";
import {readItemRules} from "./item-rules.js";
import {rulesOfItem} from "./item-template.js";
import {ruledItem} from "./ruled-item.js";
import {readFormula} from "./item-formula.js";
import {fillPlaceholders} from "./item-text.js";
import {isCoreBook, makeSourceFilter} from "./sources.js";

/** "M|XPHB" -> "M" */
export function itemTypeCode (item) {
	return String(item?.type || "").split("|")[0];
}

export function propertyCodes (item) {
	return (item?.property || []).map(p => String(typeof p === "string" ? p : p?.uid || "").split("|")[0]);
}

export function isArmor (item) {
	return ["LA", "MA", "HA"].includes(itemTypeCode(item));
}

export function isShield (item) {
	return itemTypeCode(item) === "S";
}

export function isWeapon (item) {
	return Boolean(item?.weapon) || ["M", "R"].includes(itemTypeCode(item)) || item?.weaponCategory != null;
}

const NOT_MAGIC = [undefined, null, "none", "unknown"];
/** A plain weapon has no rarity. */
export function isMagicWeapon (item) {
	const hasBonus = ["bonusWeapon", "bonusWeaponAttack", "bonusWeaponDamage"].some(field => item[field]);
	return isWeapon(item) && (hasBonus || !NOT_MAGIC.includes(item.rarity));
}

function parseBonus (v) {
	if (v == null) return 0;
	const n = Number(String(v).replace(/\s+/g, ""));
	return Number.isFinite(n) ? n : 0;
}

/** The name that the player sees: the own one, if the item has one. The rules keep using `item.name`. */
export const itemLabel = item => item?.displayName || item?.name;

/** The name of the base item in lower case: "longsword" for "+1 Longsword" and for an own item that is made from it. */
export const baseNameOf = item => String(item._baseKey || item.name).split("|")[0].toLowerCase();

/**
 * The names that a proficiency or a rule can name an item by, in lower case. A magic form has its own name and the one of
 * its base item. The name of an own item is free text, so only its template counts.
 */
export function ruleNames (item) {
	if (!item.custom) return [item.name.toLowerCase(), baseNameOf(item)];
	return item._baseKey ? [baseNameOf(item)] : [];
}

/** The common items of a ruleset. One without an edition belongs to both. */
export const baseItemsFor = (idx, ruleset) => [...idx.baseitems.values()].filter(it => it.edition !== (ruleset === "2024" ? "classic" : "one"));

/** An item for its details: with the name that the player sees, and without a source when it is an own one. */
export const shownItem = item => item && {...item, name: itemLabel(item), source: item.custom ? null : item.source};

/** The rules that an item of the data gives as the template of an own item, or null when the data does not have it. */
export function templateRules (idx, key) {
	const item = dataItem(idx, {ref: key});
	return item && rulesOfItem(item, key);
}

/** What the details of an inventory entry show: the item of the data, or the item that the entry makes. */
export const detailsOf = (idx, entry) => idx.items.get(entry?.ref) || idx.baseitems.get(entry?.ref) || shownItem(resolveItem(idx, entry));

/**
 * Resolve an inventory entry to a merged item object.
 * entry: {ref: "longsword|xphb"} or {variant: "+1 weapon|dmg", base: "longsword|phb"} or {custom: {...}}
 * An own name of an item of the data comes as `displayName`, and an own weight replaces the weight.
 */
export function resolveItem (idx, entry) {
	const item = dataItem(idx, entry);
	if (!item || entry.custom) return item;
	const label = typeof entry.name === "string" && entry.name.trim() ? entry.name.trim().slice(0, ITEM_NAME_MAX) : null;
	const weight = typeof entry.weight === "number" ? cleanWeight(entry.weight) : null;
	if (label === null && weight === null) return item;
	return {...item, ...(label === null ? {} : {displayName: label}), ...(weight === null ? {} : {weight})};
}

/** The name of a base item in a magic form, such as "+1 Shield". `nameRemove` is a plain text and counts first. */
export function variantName (base, variant) {
	const {namePrefix, nameSuffix, nameRemove} = variant.inherits || {};
	const name = typeof nameRemove === "string" && nameRemove ? String(base.name).replaceAll(nameRemove, "") : base.name;
	const full = `${namePrefix || ""}${name}${nameSuffix || ""}`;
	return full.trim() ? full : base.name;
}

/** The fields of a magic variant that change a value of the base item. The finished item does not have them. */
const CHANGES = [
	"namePrefix", "nameSuffix", "nameRemove", "propertyAdd", "propertyRemove",
	"weightMult", "weightExpression", "valueMult", "valueExpression",
];

/** The new weight or value of an item with the values of the variant, or null when the variant does not change it. */
function changedNumber (item, inh, field) {
	const byFormula = readFormula(inh[`${field}Expression`], item);
	if (byFormula !== null) return byFormula;
	const factor = inh[`${field}Mult`];
	const hasBoth = typeof factor === "number" && typeof item[field] === "number";
	return inh[field] == null && hasBoth ? item[field] * factor : null;
}

/**
 * Apply these fields to an item that has the values of the variant already. A formula comes before a factor. The price
 * of the base item is only for the formula: like 5etools, the finished item has no price when the variant gives none.
 */
function applyChanges (item, inh) {
	const changed = {};
	for (const field of ["weight", "value"]) {
		const result = changedNumber(item, inh, field);
		const rounded = result === null ? NaN : Math.round(result * 100) / 100;
		if (Number.isFinite(rounded) && rounded >= 0) changed[field] = rounded;
	}
	Object.assign(item, changed);
	if (inh.value == null && changed.value === undefined) delete item.value;
	const listOf = v => (Array.isArray(v) ? v : []);
	const [remove, add] = [listOf(inh.propertyRemove), listOf(inh.propertyAdd)];
	if (remove.length || add.length) {
		const uid = p => p?.uid || p;
		const left = listOf(item.property).filter(p => !remove.includes(uid(p)));
		item.property = [...left, ...add.filter(p => !left.some(l => uid(l) === uid(p)))];
		if (!item.property.length) delete item.property;
	}
	for (const field of CHANGES) delete item[field];
}

/** An own item, with the values of its template. */
function ownItem (idx, {name, description, weight, rules: stored}) {
	const rules = readItemRules(stored);
	const base = rules?.base ? dataItem(idx, {ref: rules.base}) : null;
	// What only belongs to the plain item: where it stands in a book, its price and its rarity.
	const {value: _value, page: _page, rarity: _rarity, reprintedAs: _reprintedAs, ...stats} = base || {};
	return {
		...(rules ? {...ruledItem(rules, stats), rules} : {}),
		name: String(name || "Item"),
		source: "Custom",
		custom: true,
		weight: Number(weight) || 0,
		entries: [...(description ? [String(description)] : []), ...(base?.entries || [])],
	};
}

/** A base item in a magic form, such as a "+1 Longsword", or null when the data does not have both. */
function magicItem (idx, baseKey, variantKey) {
	const base = getAnyItem(idx, baseKey);
	const variant = idx.magicvariants.get(lc(variantKey));
	if (!base || !variant) return null;
	const inh = variant.inherits || {};
	const merged = {...base, ...inh};
	merged.name = variantName(base, variant);
	merged.source = inh.source || variant.source || base.source;
	merged._baseKey = entKey(base.name, base.source);
	merged._variantKey = lc(variantKey);
	// What the data check found in the variant goes to the sheet, as for an item.
	if (variant._check) merged._check = [...(base._check || []), ...variant._check];
	const values = {...merged, baseName: base.name, dmgType: damageTypeName(merged.dmgType)};
	merged.entries = [...(base.entries || []), ...[fillPlaceholders(inh.entries || [], values)].flat()];
	applyChanges(merged, inh);
	return merged;
}

/** The item as the data has it, or the own item of an entry. */
function dataItem (idx, entry) {
	if (!entry) return null;
	if (entry.custom) return ownItem(idx, entry.custom);
	if (entry.variant && entry.base) return magicItem(idx, entry.base, entry.variant);
	const item = getAnyItem(idx, entry.ref);
	if (!item) return null;
	// Magic items such as "Flame Tongue Longsword" may reference a base item for weapon stats.
	const base = item.baseItem && !item.dmg1 && !item.ac ? getAnyItem(idx, item.baseItem) : null;
	if (base) {
		const {value: _, ...stats} = base; // A magic item does not cost what the plain item costs.
		return {...stats, ...item, _baseKey: entKey(base.name, base.source)};
	}
	const isBase = item.weaponCategory || isArmor(item) || isShield(item);
	return {...item, _baseKey: isBase ? entKey(item.name, item.source) : item._baseKey};
}

export function itemBonus (item, prop) {
	return parseBonus(item?.[prop]);
}

/** What the active items of an inventory add to a value, such as "bonusSavingThrow", as parts: [{name, value}]. */
export const itemParts = (inventory, prop) => inventory.filter(({active}) => active).map(({item}) => named(itemLabel(item), itemBonus(item, prop)));

/** Whether an item's magical bonuses currently apply (equipped and, if required, attuned). */
export function itemActive (entry, item) {
	if (!entry?.equipped) return false;
	if (item?.reqAttune && !entry.attuned) return false;
	return true;
}

export function damageTypeName (code) {
	return DMG_TYPE_CODES[code] || code || "";
}

/**
 * Whether a "Weapon Mastery" class feature allows melee weapons only. The data has no field for this. The
 * feature links the weapons that it allows with filters, and here each of them asks for melee weapons.
 */
export function meleeOnlyMastery (feature) {
	const filters = JSON.stringify(feature?.entries || []).match(/\{@filter [^{}]*\|items\|[^{}]*\}/g) || [];
	const ofWeapons = filters.filter(f => /weapon/i.test(f));
	return ofWeapons.length > 0 && ofWeapons.every(f => /melee weapon=/i.test(f));
}

const ATTUNE_TEXT = /\battune to up to (four|five|six|[4-6]) magic items\b/gi;
const ATTUNE_NUMBERS = new Map([["four", 4], ["five", 5], ["six", 6], ["4", 4], ["5", 5], ["6", 6]]);

/**
 * How many magic items a character can attune to: 3, or the most that the text of a feature gives. The data has no
 * field for this. The artificer and the 2024 thief say "attune to up to four magic items".
 */
export function attunementLimit (features) {
	let max = 3;
	const read = (node, depth) => {
		if (typeof node === "string") {
			for (const [, number] of stripTags(node).matchAll(ATTUNE_TEXT)) max = Math.max(max, ATTUNE_NUMBERS.get(number.toLowerCase()));
		} else if (node && typeof node === "object" && depth < 8) for (const child of Object.values(node)) read(child, depth + 1);
	};
	for (const feature of features) read(feature?.entries, 0);
	return max;
}

export const isRangedWeapon = weapon => String(weapon?.type || "").split("|")[0].toUpperCase() === "R";

/**
 * The weapons that are only another form of a weapon in the list, such as "Longsword, Silver" or "Light Crossbow
 * (Wooden Bolts)": the name starts with that weapon, and category, type, mastery and properties are the same.
 * Only the damage may differ (other ammunition). Mastery is chosen for a kind of weapon, so they are no kinds
 * of their own. Returns a Map from the key of such a copy to its weapon.
 */
export function weaponKinds (weapons) {
	const codes = list => (list || []).map(x => String(x?.uid ?? x).split("|")[0].toLowerCase()).sort().join();
	const shape = w => [w.weaponCategory, String(w.type || "").split("|")[0], codes(w.mastery), codes(w.property)].join("|").toLowerCase();
	const byName = new Map();
	for (const w of weapons) byName.set(String(w.name).toLowerCase(), [...(byName.get(String(w.name).toLowerCase()) || []), w]);
	const copies = new Map();
	for (const w of weapons) {
		const m = /^(.+?)(?:, [^,()]+| \([^()]+\))$/.exec(String(w.name));
		const base = m ? byName.get(m[1].toLowerCase())?.find(b => shape(b) === shape(w)) : null;
		if (base) copies.set(entKey(w.name, w.source), base);
	}
	return copies;
}

/** Weapons a character could use with Weapon Mastery (base weapons that have a mastery property). */
export function masteryWeapons (idx, ruleset) {
	const out = [];
	for (const it of idx.baseitems.values()) {
		if (!Array.isArray(it.mastery) || !it.mastery.length) continue;
		if (ruleset === "2014") continue;
		out.push(it);
	}
	return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Tool items by category for proficiency choices: [{name (lower case), item}], sorted by name. */
export function toolOptionItems (idx, ruleset, category) {
	const codes = {__proto__: null, artisan: ["AT"], instrument: ["INS"], gaming: ["GS"], any: ["AT", "INS", "GS", "T"]}[category] || ["AT", "INS", "GS", "T"];
	const seen = new Set();
	const out = [];
	for (const it of [...idx.baseitems.values(), ...idx.items.values()]) {
		if (!codes.includes(itemTypeCode(it))) continue;
		if (it.rarity && it.rarity !== "none") continue;
		if (ruleset === "2024" && it.edition === "classic") continue;
		if (ruleset === "2014" && it.edition === "one") continue;
		const name = lc(it.name);
		if (seen.has(name)) continue;
		seen.add(name);
		out.push({name, item: it});
	}
	return out.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

const EQUIPMENT_TYPE_TESTS = {
		weaponSimple: it => it.weaponCategory === "simple",
		weaponMartial: it => it.weaponCategory === "martial",
		weaponSimpleMelee: it => it.weaponCategory === "simple" && itemTypeCode(it) === "M",
		weaponSimpleRanged: it => it.weaponCategory === "simple" && itemTypeCode(it) === "R",
		weaponMartialMelee: it => it.weaponCategory === "martial" && itemTypeCode(it) === "M",
		weaponMartialRanged: it => it.weaponCategory === "martial" && itemTypeCode(it) === "R",
		instrumentMusical: it => itemTypeCode(it) === "INS",
		toolArtisan: it => itemTypeCode(it) === "AT",
		setGaming: it => itemTypeCode(it) === "GS",
		focusSpellcastingArcane: it => itemTypeCode(it) === "SCF" && /arcane|crystal|orb|rod|staff|wand/i.test(it.name),
		focusSpellcastingDruidic: it => itemTypeCode(it) === "SCF" && /sprig|totem|wooden staff|yew wand|druidic/i.test(it.name),
		focusSpellcastingHoly: it => itemTypeCode(it) === "SCF" && /amulet|emblem|reliquary|holy/i.test(it.name),
};

const LATER_AGES = new Set(["renaissance", "modern", "futuristic"]);
/** 5etools marks firearms and other goods of later times. */
export const isOfLaterAge = item => LATER_AGES.has(item.age);

/**
 * Items for an equipment "equipmentType" placeholder (starting equipment).
 * 5etools keeps some of them in the base items (weapons, tools, focuses) and some in the normal items
 * (gaming sets), so both lists count. Magic items never count.
 * `policy` has the allowed sources. Firearms and other goods of later ages are there only if the list of allowed sources
 * names their book, and it is no core book: the core books have them as an idea for the DM. A list that would be empty
 * goes without the first rule, and then without the second one.
 */
export function equipmentTypeOptions (idx, ruleset, equipmentType, policy) {
	// The name comes from game data: an own-property check keeps "constructor" and "__proto__" out.
	const pred = Object.hasOwn(EQUIPMENT_TYPE_TESTS, equipmentType) ? EQUIPMENT_TYPE_TESTS[equipmentType] : null;
	if (!pred) return [];
	const fitting = [...idx.baseitems.values(), ...idx.items.values()].filter(it => {
		if (it.rarity && it.rarity !== "none") return false;
		if (ruleset === "2024" && it.edition === "classic") return false;
		if (ruleset === "2014" && it.edition === "one") return false;
		return pred(it);
	});
	const isAllowed = makeSourceFilter(policy);
	const isNamed = source => policy?.mode === "whitelist" && isAllowed(source) && !isCoreBook(source);
	const usual = fitting.filter(it => !isOfLaterAge(it) || isNamed(it.source));
	const found = [usual.filter(it => isAllowed(it.source)), usual, fitting].find(list => list.length) || [];
	return [...new Set(found.map(it => entKey(it.name, it.source)))].sort();
}
