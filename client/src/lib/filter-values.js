// Filter values for spells, feats and items, read from 5etools entries. Plain functions without React code.
// The data is untrusted, so every field is checked and the results are always strings or lists of strings.

import {damageTypeName} from "../../../shared/engine/items.js";

const ABILITY_NAMES = {str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma"};

const cap = text => (text ? text[0].toUpperCase() + text.slice(1) : "");
const words = list => (Array.isArray(list) ? list : []).filter(x => typeof x === "string" && x).map(x => cap(x.toLowerCase().slice(0, 40)));

/** Casting time group: Action, Bonus action, Reaction, Minute or longer, Other. */
function timeGroup (sp) {
	const unit = Array.isArray(sp?.time) ? sp.time[0]?.unit : null;
	if (unit === "action") return "Action";
	if (unit === "bonus") return "Bonus action";
	if (unit === "reaction") return "Reaction";
	if (unit === "minute" || unit === "hour" || unit === "day") return "Minute or longer";
	return "Other";
}

/** Duration group: Instantaneous, Concentration, Timed, Permanent, Special. */
function durationGroup (sp) {
	const d = Array.isArray(sp?.duration) ? sp.duration[0] : null;
	if (!d || typeof d !== "object") return "Special";
	if (d.type === "instant") return "Instantaneous";
	if (d.type === "timed") return d.concentration ? "Concentration" : "Timed";
	if (d.type === "permanent") return "Permanent";
	return "Special";
}

/** Values of a spell for the filter groups that the list offers besides level, school and source. */
export function spellFilterValues (sp) {
	const c = sp?.components && typeof sp.components === "object" ? sp.components : {};
	return {
		time: timeGroup(sp),
		duration: durationGroup(sp),
		components: ["v", "s", "m"].filter(k => c[k]).map(k => k.toUpperCase()),
		damage: words(sp?.damageInflict),
		save: words(sp?.savingThrow),
		condition: words(sp?.conditionInflict),
	};
}

/** Values of a feat: the abilities it can raise and the level prerequisites. */
export function featFilterValues (ft) {
	const abilityBonus = [];
	for (const a of Array.isArray(ft?.ability) ? ft.ability : []) {
		if (!a || typeof a !== "object") continue;
		const keys = a.choose && typeof a.choose === "object" ? (Array.isArray(a.choose.from) ? a.choose.from : []) : Object.keys(a);
		for (const k of keys) if (typeof k === "string" && Object.hasOwn(ABILITY_NAMES, k) && !abilityBonus.includes(ABILITY_NAMES[k])) abilityBonus.push(ABILITY_NAMES[k]);
	}
	const prereqLevel = [];
	for (const p of Array.isArray(ft?.prerequisite) ? ft.prerequisite : []) {
		const raw = p && typeof p === "object" ? p.level : null;
		const n = Number(raw && typeof raw === "object" ? raw.level : raw);
		const label = Number.isInteger(n) && n >= 1 && n <= 30 ? `Level ${n}` : null;
		if (label && !prereqLevel.includes(label)) prereqLevel.push(label);
	}
	return {abilityBonus, prereqLevel};
}

const RECHARGE_NAMES = new Map([["restShort", "Short rest"], ["restLong", "Long rest"], ["dawn", "Dawn"], ["dusk", "Dusk"], ["midnight", "Midnight"], ["round", "Round"], ["special", "Special"]]);
/** The price groups of the filter, by the first price in copper that is too high for the group. */
const COSTS = [[100, "Under 1 gp"], [1000, "1 to 9 gp"], [5000, "10 to 49 gp"], [10000, "50 to 99 gp"], [50000, "100 to 499 gp"], [Infinity, "500 gp or more"]];
export const NO_PRICE = "No price";
export const COST_ORDER = [...COSTS.map(([, label]) => label), NO_PRICE];
const FOCUS_KINDS = new Map([["arcane", "Arcane focus"], ["druid", "Druidic focus"], ["holy", "Holy symbol"]]);
/** The bonuses that the filter knows: a field of the item, and what the number counts for. */
const BONUSES = [
	["bonusWeapon", "Weapon"], ["bonusWeaponAttack", "Weapon"], ["bonusAc", "Armor Class"], ["bonusSpellAttack", "Spell attacks"],
	["bonusSpellSaveDc", "Spell save DC"], ["bonusSavingThrow", "Saving throws"], ["bonusAbilityCheck", "Ability checks"],
];

const typeCode = item => String(item?.type || "").split("|")[0];
const unique = list => [...new Set(list.filter(Boolean))];
const filled = v => (Array.isArray(v) ? v.length > 0 : Boolean(v));

function costGroup (item) {
	const cp = item?.value;
	return typeof cp === "number" && cp >= 0 ? COSTS.find(([limit]) => cp < limit)[1] : NO_PRICE;
}

/** The yes-or-no traits of an item, as one group. */
function itemTraits (item) {
	const magic = Boolean(item.rarity) && item.rarity !== "none";
	return [
		magic ? "Magic" : "Mundane",
		item.ability && "Changes an ability score",
		(typeof item.charges === "number" || typeof item.charges === "string") && "Has charges",
		filled(item.attachedSpells) || (item.attachedSpells && typeof item.attachedSpells === "object" && Object.keys(item.attachedSpells).length) ? "Casts spells" : null,
		item.curse && "Cursed",
		item.sentient && "Sentient",
		(["P", "SC"].includes(typeCode(item)) || (Array.isArray(item.miscTags) && item.miscTags.includes("CNS"))) && "Consumable",
		item.containerCapacity && "Container",
		filled(item.packContents) && "Pack of items",
		filled(item.light) && "Gives light",
		item.modifySpeed && "Changes the speed",
		item.grantsProficiency && "Gives a proficiency",
		item.grantsLanguage && "Gives a language",
		item.stealth && "Stealth disadvantage",
		item.strength && "Needs Strength",
	].filter(Boolean);
}

/**
 * Values of an item for the filter groups besides type, rarity and source. `names` turns the short codes of the
 * data into names: {property(uid), mastery(uid)}.
 */
export function itemFilterValues (item, names = {}) {
	const it = item && typeof item === "object" ? item : {};
	const code = typeCode(it);
	const named = (list, name) => unique((Array.isArray(list) ? list : []).map(x => (typeof x === "string" ? x : x?.uid)).filter(x => typeof x === "string" && x)
		.map(uid => cap(String(name?.(uid) || uid.split("|")[0]).slice(0, 40))));
	const weapon = Boolean(it.weapon || it.weaponCategory || code === "M" || code === "R");
	const guards = [["resist", "resistance"], ["immune", "immunity"]].flatMap(([key, what]) => words(it[key]).map(x => `${x} ${what}`));
	return {
		weapon: weapon ? unique([it.weaponCategory === "simple" ? "Simple" : it.weaponCategory === "martial" ? "Martial" : null, code === "R" ? "Ranged" : code === "M" ? "Melee" : null, it.firearm === true ? "Firearm" : null]) : [],
		property: named(it.property, names.property),
		mastery: named(it.mastery, names.mastery),
		damage: words([typeof it.dmgType === "string" ? damageTypeName(it.dmgType) : null]),
		cost: costGroup(it),
		tier: typeof it.tier === "string" ? cap(it.tier.slice(0, 20)) : null,
		attuneBy: unique(words((Array.isArray(it.reqAttuneTags) ? it.reqAttuneTags : []).map(x => x?.class).filter(x => typeof x === "string").map(x => x.split("|")[0]))),
		bonus: unique(BONUSES.map(([key, label]) => (/^\+?\d{1,2}$/.test(String(it[key] ?? "")) ? `${label} +${Number(it[key])}` : null))),
		guard: guards,
		recharge: typeof it.recharge === "string" ? RECHARGE_NAMES.get(it.recharge) || "Special" : null,
		focus: unique([FOCUS_KINDS.get(it.scfType), ...words(it.focus)]),
		poison: words(it.poisonTypes),
		age: typeof it.age === "string" ? cap(it.age.slice(0, 20)) : null,
		trait: itemTraits(it),
	};
}
