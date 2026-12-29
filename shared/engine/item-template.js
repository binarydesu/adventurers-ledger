// The rules that an item of the data gives as the template of an own item.
import {ABILITIES, DAMAGE_TYPES, DMG_TYPE_CODES, stripTags} from "../util.js";
import {
	ARMOR_WEIGHTS, BONUSES, ITEM_KINDS, RECHARGES, RULE_LIMITS, WEAPON_PROPERTIES, codeOf, diceText, kindGroup, readItemRules, wholeIn,
} from "./item-rules.js";

const isWeaponItem = item => Boolean(item.weapon) || item.weaponCategory != null || ["M", "R"].includes(codeOf(item.type));

/** The kind that an item of the data would have as an own item. */
export function kindOfItem (item) {
	const type = codeOf(item.type ?? "");
	if (isWeaponItem(item)) return type === "R" ? "ranged" : "melee";
	if (["LA", "MA", "HA"].includes(type)) return "armor";
	if (type === "AF") return "ammunition";
	for (const [kind, x] of ITEM_KINDS) if (x.type && x.type === type) return kind;
	if (item.staff) return "staff";
	return item.wondrous ? "wondrous" : "other";
}

/** Whether an item of the data can be the template for a kind. A magic staff is a weapon too, so it fits both. */
export const fitsKind = (item, kind) => kindOfItem(item) === kind || (kind === "staff" && Boolean(item.staff));

const listOf = value => (Array.isArray(value) ? value : []);
/** The whole number in a value such as "+1", or 0. */
const whole = value => (/^\s*[+-]?\d+\s*$/.test(value) ? Number(value) : 0);
/** The day has one recharge in the form. */
const SAME_RECHARGE = {__proto__: null, dusk: "dawn", midnight: "dawn"};

function weaponRules (item, kind) {
	const codes = listOf(item.property).map(codeOf);
	return {
		category: item.weaponCategory,
		damage: item.dmg1,
		damageType: DMG_TYPE_CODES[item.dmgType] || "bludgeoning",
		twoHands: item.dmg2,
		properties: (WEAPON_PROPERTIES[kind] || []).filter(x => codes.includes(x)),
		range: item.range,
		ammunition: item.ammoType,
	};
}

function armorRules (item) {
	const type = codeOf(item.type ?? "");
	return {
		weight: Object.keys(ARMOR_WEIGHTS).find(x => ARMOR_WEIGHTS[x] === type),
		armorClass: whole(item.ac) || 10,
		stealth: Boolean(item.stealth),
		strength: whole(item.strength),
	};
}

function bonusRules (item, kind) {
	const bonusOf = (field, prop) => (field === "weapon" && kindGroup(kind) !== "weapon" ? 0 : whole(item[prop]));
	return Object.fromEntries(BONUSES.map(([field, prop]) => [field, bonusOf(field, prop)]));
}

function abilityRules ({ability}) {
	const has = ability && typeof ability === "object" ? ability : {};
	const changeOf = ab => {
		if (wholeIn(has.static?.[ab], 1, RULE_LIMITS.abilityScore)) return {set: has.static[ab]};
		return has[ab] ? {add: has[ab]} : null;
	};
	return Object.fromEntries(ABILITIES.map(ab => [ab, changeOf(ab)]));
}

function chargeRules (item) {
	const recharge = SAME_RECHARGE[item.recharge] || item.recharge;
	const amount = diceText(stripTags(String(item.rechargeAmount ?? ""))) || String(whole(item.rechargeAmount) || "");
	return {
		charges: whole(item.charges),
		recharge: RECHARGES.includes(recharge) ? recharge : null,
		regain: recharge === "dawn" ? amount : null,
	};
}

/**
 * The rules that an item of the data gives as a template: {base, kind, ...}. `key` is its key. A value that the form
 * cannot hold is left out.
 */
export function rulesOfItem (item, key) {
	const kind = kindOfItem(item);
	const all = {
		kind,
		base: key,
		...weaponRules(item, kind),
		...armorRules(item),
		...bonusRules(item, kind),
		abilities: abilityRules(item),
		resist: listOf(item.resist).filter(x => DAMAGE_TYPES.includes(x)),
		attune: Boolean(item.reqAttune),
		...chargeRules(item),
	};
	// One value that the form cannot hold must not cost the others, so they come one after the other.
	let rules = readItemRules({kind, base: key, weight: all.weight, armorClass: 10}) || {kind, base: key};
	for (const [field, value] of Object.entries(all)) {
		// The damage of a weapon counts only with its type.
		const needed = field === "damage" ? {damageType: all.damageType} : {};
		rules = readItemRules({...rules, ...needed, [field]: value}) || rules;
	}
	return rules;
}
