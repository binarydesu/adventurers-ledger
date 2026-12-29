// An own item with the fields that an item of the data has, so that the rest of the engine sees no difference.
import {DMG_TYPE_CODES} from "../util.js";
import {ARMOR_WEIGHTS, BONUSES, ITEM_KINDS, WEAPON_PROPERTIES, codeOf} from "./item-rules.js";

/** The fields of an item of the data that the form sets. With a kind, the form has the last word, also when it is empty. */
const MAGIC_DATA = [...BONUSES.map(([, prop]) => prop), "ability", "resist", "reqAttune", "charges", "recharge", "rechargeAmount"];
const KIND_DATA = [
	"type", "property", "weapon", "weaponCategory", "dmg1", "dmg2", "dmgType", "range", "ammoType",
	"armor", "ac", "stealth", "strength", "staff", "wondrous",
];
const ALL_PROPERTIES = new Set([...Object.values(WEAPON_PROPERTIES).flat(), "V", "A"]);

const signed = n => (n < 0 ? String(n) : `+${n}`);
const codeOfDamage = name => Object.keys(DMG_TYPE_CODES).find(code => DMG_TYPE_CODES[code] === name);

/** The fields of a weapon. A property that the form does not have stays from the template. */
function weaponFields ({category, damage, damageType, twoHands, properties = [], range, ammunition}, template) {
	const more = (Array.isArray(template.property) ? template.property : []).filter(p => !ALL_PROPERTIES.has(codeOf(p)));
	return {
		weapon: true,
		weaponCategory: category,
		...(damage ? {dmg1: damage, dmgType: codeOfDamage(damageType)} : {}),
		...(twoHands ? {dmg2: twoHands} : {}),
		property: [...properties, ...(twoHands ? ["V"] : []), ...(ammunition ? ["A"] : []), ...more],
		...(range ? {range} : {}),
		...(ammunition ? {ammoType: ammunition} : {}),
	};
}

/** What the kind says, as the fields of the data. */
function kindFields (rules, template) {
	const {type, field, group} = ITEM_KINDS.get(rules.kind);
	const base = {...(type ? {type} : {}), ...(field ? {[field]: true} : {})};
	if (group === "weapon") return {...base, ...weaponFields(rules, template)};
	if (rules.kind === "shield") return {...base, ac: rules.armorClass};
	if (rules.kind !== "armor") return base;
	return {
		type: ARMOR_WEIGHTS[rules.weight],
		armor: true,
		ac: rules.armorClass,
		...(rules.stealth ? {stealth: true} : {}),
		...(rules.strength ? {strength: String(rules.strength)} : {}),
	};
}

/** The changes of ability scores as the data has them: {str: 2, static: {con: 19}}. */
function abilityField (abilities) {
	const added = Object.entries(abilities).filter(([, x]) => x.add).map(([ab, x]) => [ab, x.add]);
	const fixed = Object.entries(abilities).filter(([, x]) => x.set).map(([ab, x]) => [ab, x.set]);
	return {...Object.fromEntries(added), ...(fixed.length ? {static: Object.fromEntries(fixed)} : {})};
}

/** What makes the item magic, as the fields of the data. Only `extraDamage` is new, because the data has extra damage as text. */
function magicFields ({abilities, extra, resist, attune, charges, recharge, regain, ...rules}) {
	return {
		...Object.fromEntries(BONUSES.filter(([field]) => rules[field]).map(([field, prop]) => [prop, signed(rules[field])])),
		...(Object.keys(abilities || {}).length ? {ability: abilityField(abilities)} : {}),
		...(extra ? {extraDamage: extra} : {}),
		...(resist ? {resist} : {}),
		...(attune ? {reqAttune: true} : {}),
		...(charges ? {charges, ...(recharge ? {recharge} : {}), ...(regain ? {rechargeAmount: regain} : {})} : {}),
	};
}

/** The fields of an own item: those of its template (`template`, or {}), with what the rules say. */
export function ruledItem (rules, template) {
	if (!rules.kind) return {...template, ...magicFields(rules)};
	const isOther = rules.kind === "other";
	const set = new Set(isOther ? MAGIC_DATA : [...MAGIC_DATA, ...KIND_DATA]);
	const kept = Object.fromEntries(Object.entries(template).filter(([field]) => !set.has(field)));
	return {...kept, ...magicFields(rules), ...(isOther ? {} : kindFields(rules, template))};
}
