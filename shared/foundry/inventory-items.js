// The inventory of a character as items of an export. A bag becomes a container, and its contents point to it.

import {entity, slug} from "./item-documents.js";
import {PICTURES, itemPicture} from "./pictures.js";
import {textToHtml} from "./text.js";
import {chargesField, entryCharges} from "./uses.js";
import {isMagic} from "../engine/item-rules.js";
import {resolveItem, itemTypeCode, propertyCodes, isArmor, isShield, itemLabel, baseNameOf, ruleNames} from "../engine/items.js";
import {spellHolder} from "../engine/spell-holders.js";
import {DMG_TYPE_CODES, lc} from "../util.js";

const gp = cp => Math.round((Number(cp) || 0)) / 100;

// The keys of these tables come from the data. `__proto__: null` keeps "constructor" and the like out.
export const WEAPON_PROPERTIES = Object.freeze({
	__proto__: null, A: "amm", AF: "amm", BF: "fir", F: "fin", H: "hvy", L: "lgt", LD: "lod", R: "rch", RLD: "lod", S: "spc", T: "thr",
	"2H": "two", V: "ver",
});
const ARMOR = Object.freeze({__proto__: null, LA: "light", MA: "medium", HA: "heavy"});
/** The most that Dexterity adds. Null is no limit. */
const ARMOR_DEX = Object.freeze({__proto__: null, medium: 2, heavy: 0});
const TOOLS = Object.freeze({__proto__: null, GS: "game", AT: "art", INS: "music", T: ""});
const CONSUMABLES = Object.freeze({__proto__: null, P: "potion", SC: "scroll", A: "ammo", AF: "ammo"});
/** The equipment types of the dnd5e system for items with charges. */
const WORN_TYPES = Object.freeze({__proto__: null, WD: "wand", RD: "rod", RG: "ring"});

/** Foundry knows an item of a book by this. An own item has none. */
const baseItemOf = item => (ruleNames(item).length ? slug(baseNameOf(item)) : "");

/**
 * The damage and the magic bonus of an own weapon. Foundry finds a weapon of a book by its name, but nobody has this one.
 * Each part of the extra damage names its type, as Foundry writes it in a formula.
 */
function ownWeapon (item) {
	if (!item.rules) return {};
	const part = dice => {
		const m = /^(\d+)d(\d+)$/.exec(dice || "");
		return m ? {number: Number(m[1]), denomination: Number(m[2])} : null;
	};
	const types = DMG_TYPE_CODES[item.dmgType] ? [DMG_TYPE_CODES[item.dmgType]] : [];
	const [base, versatile] = [part(item.dmg1), part(item.dmg2)];
	const extraFormula = ({dice, type}) => `${dice.replace(/([+-])(\d+)$/, `[${type}] $1 $2`)}[${type}]`;
	const bonus = (item.rules.extra || []).map(extraFormula).join(" + ");
	return {
		...(item.rules.weapon ? {magicalBonus: item.rules.weapon} : {}),
		...(base ? {damage: {base: {...base, bonus, types}, ...(versatile ? {versatile: {...versatile, bonus, types}} : {})}} : {}),
	};
}

// --- One item: {type, fields}. `fields` are the ones that only this type has -----------------------------

function containerOf (item, {magic, place}) {
	const total = list => (Array.isArray(list) ? list.reduce((sum, n) => sum + (Number(n) || 0), 0) : null);
	return {type: "container", fields: {
		properties: [...magic, ...(place.weightless ? ["weightlessContents"] : [])],
		capacity: {
			weight: {value: total(item.containerCapacity?.weight), units: "lb"},
			volume: {value: total(item.containerCapacity?.volume), units: "cubicFoot"},
		},
	}};
}

function weaponOf (item, {code, magic, place, proficiencies}) {
	const [value, long] = String(item.range || "").split("/").map(Number).map(n => (Number.isFinite(n) && n > 0 ? n : null));
	const category = item.weaponCategory === "martial" ? "martial" : "simple";
	return {type: "weapon", fields: {
		...ownWeapon(item),
		// Foundry knows the proficiency with all simple or all martial weapons, but not one with some of them.
		proficient: place?.proficient && !proficiencies.weapons.includes(category) ? 1 : null,
		type: {value: `${category}${code === "R" ? "R" : "M"}`, baseItem: baseItemOf(item)},
		properties: [...new Set([...propertyCodes(item).map(p => WEAPON_PROPERTIES[p]).filter(Boolean), ...magic])],
		mastery: Array.isArray(item.mastery) && item.mastery[0] ? lc(String(item.mastery[0]).split("|")[0]) : "",
		range: {value, long: long ?? null, units: "ft"},
	}};
}

function armorOf (item, {code, magic}) {
	const kind = isShield(item) ? "shield" : ARMOR[code];
	return {type: "equipment", fields: {
		type: {value: kind, baseItem: baseItemOf(item)},
		armor: {value: Number(item.ac) || 0, ...(item.rules?.ac ? {magicalBonus: item.rules.ac} : {}), dex: ARMOR_DEX[kind] ?? null},
		strength: Number(item.strength) || null,
		properties: [...(item.stealth ? ["stealthDisadvantage"] : []), ...magic],
	}};
}

function wornOf (item, {code, magic}) {
	return {type: "equipment", fields: {type: {value: WORN_TYPES[code] || (item.wondrous ? "wondrous" : "trinket"), baseItem: ""}, properties: magic}};
}

const lootOf = properties => ({type: "loot", fields: {type: {value: "gear", subtype: ""}, properties}});

/** `place` is what the sheet says about the entry. `hasCharges` says that the item has uses in Foundry. */
function typeOf (item, entry, {place, hasCharges, proficiencies}) {
	const code = itemTypeCode(item);
	const magic = isMagic(item.rules) || (item.rarity && item.rarity !== "none") ? ["mgc"] : [];
	const about = {code, magic, place, proficiencies};
	const isWeapon = item.weapon || ["M", "R"].includes(code);
	const isWorn = isArmor(item) || isShield(item);
	// A bag that is also a weapon or armor keeps that type. Its contents then stay outside.
	if (place?.bag && (entry.custom || !(isWeapon || isWorn))) return containerOf(item, about);
	if (isPlain(entry, item)) return lootOf([]);
	if (isWeapon) return weaponOf(item, about);
	if (isWorn) return armorOf(item, about);
	if (code in TOOLS) return {type: "tool", fields: {type: {value: TOOLS[code], baseItem: ""}, properties: magic}};
	if (code in CONSUMABLES) return {type: "consumable", fields: {type: {value: CONSUMABLES[code], subtype: ""}, properties: magic}};
	// Foundry has no uses for the type "loot". It also forgets there whether the character wears the item.
	if (hasCharges || entry.equipped || entry.attuned || item.reqAttune || item.wondrous || item.rules) return wornOf(item, about);
	return lootOf(magic);
}

/** An own item without rules is only a thing to carry. */
const isPlain = (entry, item) => entry.custom && !item.rules;

// --- What all types have -----------------------------------------------------------------------------------

function attunementOf (entry, item) {
	if (!item.reqAttune) return "";
	return entry.attuned ? "attuned" : "required";
}

/** The text of an item. The note of the player stands above it, so that Foundry shows it. */
function descriptionOf (documents, entry, item) {
	if (!entry.custom) {
		const {value, chat} = documents.description(item.entries, "item", item);
		return {value: `${entry.notes ? textToHtml(entry.notes) : ""}${value}`, chat};
	}
	// The own description is the first entry. Behind it comes the text of the template.
	const {description} = entry.custom;
	return {value: `${textToHtml(description || "")}${documents.fullText(item.entries.slice(description ? 1 : 0))}`, chat: ""};
}

function physicalFields (documents, entry, item) {
	return {
		description: descriptionOf(documents, entry, item),
		source: entry.custom ? documents.sourceOf(null) : documents.sourceOf(item),
		quantity: Math.max(0, Number(entry.qty) || 0),
		weight: {value: Number(item.weight) || 0, units: "lb"},
		price: {value: gp(item.value), denomination: "gp"},
		equipped: Boolean(entry.equipped),
		attuned: Boolean(entry.attuned),
		attunement: attunementOf(entry, item),
		identifier: slug(item.name),
	};
}

/** What an import of this app needs to get the same entry back. */
function flagsOf (entry, item) {
	if (entry.custom) return {custom: true, description: entry.custom.description || "", ...(item.rules ? {rules: item.rules} : {})};
	const ids = entry.variant ? {variant: entry.variant, base: entry.base} : {ref: entry.ref};
	return {
		...ids,
		...(entry.spell ? {spell: entry.spell} : {}),
		// What the player changed about an item of the data.
		...(entry.name ? {name: entry.name} : {}),
		...(entry.weight === undefined ? {} : {weight: entry.weight}),
		...(entry.notes ? {notes: entry.notes} : {}),
		...(entry.spell && !spellHolder(item) ? {} : entity("item", item)),
	};
}

export function addInventory (documents, {char, sheet, idx}) {
	const places = new Map(sheet.inventory.map(i => [i.id, i]));
	const containers = new Map(); // inventory id of a bag -> Foundry item
	const contained = []; // [Foundry item, inventory id of its bag]
	for (const entry of char.inventory || []) {
		const item = resolveItem(idx, entry);
		if (!item) continue;
		const place = places.get(entry.id);
		const charges = entryCharges(entry, item);
		const {type, fields} = typeOf(item, entry, {place, hasCharges: Boolean(charges), proficiencies: sheet.proficiencies});
		const document = documents.add({
			type,
			name: itemLabel(item),
			img: isPlain(entry, item) ? PICTURES.item : itemPicture(item, Boolean(place?.bag)),
			system: {...physicalFields(documents, entry, item), ...fields},
			flags: flagsOf(entry, item),
			seed: `item|${entry.id}`,
		});
		if (type === "container") containers.set(entry.id, document);
		if (charges) document.system.uses = chargesField(charges, item, char.state);
		if (place?.container) contained.push([document, place.container]);
	}
	for (const [document, bagId] of contained) {
		const bag = containers.get(bagId);
		if (bag) document.system.container = bag._id;
	}
}
