// Which weapons a character is proficient with: by category, by name, or by a filter of the data.
import {displayName} from "../util.js";
import {readFilter} from "./filters.js";
import {isRangedWeapon, propertyCodes, ruleNames} from "./items.js";

const lc = s => String(s ?? "").toLowerCase();

// The names of the weapon properties in a filter, by the code that a weapon has.
const PROPERTY_NAMES = new Map([
	["A", "ammunition"], ["AF", "ammunition"], ["BF", "burst fire"], ["F", "finesse"], ["H", "heavy"], ["L", "light"],
	["LD", "loading"], ["R", "reach"], ["RLD", "reload"], ["S", "special"], ["T", "thrown"], ["2H", "two-handed"],
	["V", "versatile"],
]);

function categoryOf (type) {
	if (/martial/.test(type)) return "martial";
	return /simple/.test(type) ? "simple" : null;
}

/**
 * Reads a weapon filter such as "type=simple weapon;martial weapon|property=finesse;!heavy". `ranges` has "melee"
 * or "ranged", and `without` has the properties with "!" (not).
 */
export function readWeaponFilter (text) {
	const parts = readFilter(text);
	const types = parts.get("type") || [];
	const properties = parts.get("property") || [];
	return {
		types,
		categories: types.map(categoryOf).filter(Boolean),
		ranges: ["melee", "ranged"].filter(range => types.includes(`${range} weapon`)),
		properties: properties.filter(p => !p.startsWith("!")),
		without: properties.filter(p => p.startsWith("!")).map(p => p.slice(1).trim()),
	};
}

/** Whether a weapon is in a filter: its category, melee or ranged, one of the properties, and none of those with "!". */
export function fitsWeaponFilter (weapon, {categories, ranges, properties, without}) {
	const own = propertyCodes(weapon).flatMap(code => [lc(code), PROPERTY_NAMES.get(code)]);
	return (!categories.length || categories.includes(lc(weapon.weaponCategory)))
		&& (!ranges.length || ranges.includes(isRangedWeapon(weapon) ? "ranged" : "melee"))
		&& (!properties.length || properties.some(p => own.includes(p)))
		&& !without.some(p => own.includes(p));
}

/** The weapons of a filter in words, such as "Martial weapons (Finesse or Light, not Heavy)". */
export function describeWeaponFilter ({categories, ranges, properties, without}) {
	const names = list => [...new Set(list)].sort().map(displayName).join(" or ");
	const category = ["simple", "martial"].filter(c => categories.includes(c)).join(" and ");
	const range = ranges.length === 1 ? ranges[0] : "";
	const weapons = [category, range, "weapons"].filter(Boolean).join(" ");
	const limits = [names(properties), without.length ? `not ${names(without)}` : ""].filter(Boolean).join(", ");
	return `${weapons[0].toUpperCase()}${weapons.slice(1)}${limits ? ` (${limits})` : ""}`;
}

/**
 * Whether a character with these proficiencies is proficient with a weapon. `weapons` has the categories, `weaponNames`
 * the names in lower case without an "s" at the end, and `weaponFilters` the filters from `readWeaponFilter`.
 */
export function isProficientWeapon ({weapons, weaponNames, weaponFilters}, weapon) {
	if (!weapon) return false;
	if (weapon.weaponCategory && weapons.has(lc(weapon.weaponCategory))) return true;
	if (ruleNames(weapon).some(name => weaponNames.has(name) || weaponNames.has(name.replace(/s$/, "")))) return true;
	if (weapon.firearm && weapons.has("firearms")) return true;
	return weaponFilters.some(filter => fitsWeaponFilter(weapon, filter));
}
