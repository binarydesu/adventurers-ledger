// Things that a character uses up: healing potions and ammunition. The data is untrusted, so every field is checked.
import {parseUid, lc} from "../util.js";
import {parseDice} from "../dice.js";
import {applyHeal} from "./damage.js";
import {isWeapon, itemLabel, itemTypeCode} from "./items.js";

// "You regain {@dice 2d4 + 2} hit points when you drink this potion".
const REGAIN = /\bregains? \{@(?:dice|heal) ([^}|]{1,40})/;
export const AMMO_TYPES = new Set(["A", "AF"]);
/** The answer "do not count my ammunition" of a weapon. */
export const NO_AMMO_COUNT = "off";

/** The dice that a potion heals, such as "2d4+2", or null. An own potion has them in its rules. */
export function healingDice (item) {
	if (itemTypeCode(item) !== "P") return null;
	if (item.rules?.heal) return item.rules.heal;
	const dice = REGAIN.exec(JSON.stringify(item.entries || []))?.[1].replace(/\s+/g, "");
	try {
		return dice && parseDice(dice) ? dice : null;
	} catch {
		return null;
	}
}

/** The inventory with one less of an entry. The last one of a potion goes. */
function takeOne (inventory, id, keep) {
	const less = inventory.map(e => (e.id === id ? {...e, qty: Math.max(0, (e.qty ?? 1) - 1)} : e));
	return less.filter(e => keep || e.id !== id || e.qty > 0);
}

/** The character after a potion: the hit points go up, and the quantity goes down. null when the potion is gone. */
export function drinkPotion (char, entryId, amount, hpMax) {
	const entry = (char.inventory || []).find(e => e.id === entryId);
	if (!entry || (entry.qty ?? 1) < 1) return null;
	const state = structuredClone(char.state);
	applyHeal(state, amount, hpMax);
	return {...char, state, inventory: takeOne(char.inventory, entryId, false)};
}

/**
 * The ammunition of a weapon: {name, options: [{id, name, qty}], id, qty, off, item}. `item` is the entry of the data that
 * the weapon shoots with, or null. The result is null for a weapon that uses none.
 * `items` are the inventory rows of `evaluate`: {entry, item}. The player's choice is in the entry of the weapon.
 * Without one, the first ammunition that is left counts. A closed bundle is no ammunition until it is unpacked.
 */
export function weaponAmmo (entry, weapon, items) {
	if (typeof weapon.ammoType !== "string" || !weapon.ammoType) return null;
	const {name} = parseUid(weapon.ammoType, weapon.source || "PHB");
	const kind = lc(name);
	if (!kind) return null;
	const fits = ({item}) => {
		const label = lc(item.name);
		// An own bow can have "arrow" in its name, and it is still no arrow.
		if (item.custom) return !isWeapon(item) && label.includes(kind);
		return AMMO_TYPES.has(itemTypeCode(item)) && !item.packContents && (label.includes(kind) || kind.includes(label));
	};
	const options = items.filter(fits).map(({entry: e, item}) => ({id: e.id, name: itemLabel(item), qty: Number.isInteger(e.qty) ? e.qty : 1}));
	const off = entry.ammo === NO_AMMO_COUNT;
	const chosen = off ? null : options.find(o => o.id === entry.ammo) || options.find(o => o.qty > 0) || options[0] || null;
	const item = items.find(({entry: e}) => e.id === chosen?.id)?.item || null;
	return {name, options, id: chosen?.id ?? null, qty: chosen?.qty ?? 0, off, item};
}

/** The character after a shot. The entry stays at 0, so that the player can count up again. */
export const shoot = (char, ammoId) => ({...char, inventory: takeOne(char.inventory || [], ammoId, true)});

/** The character with another ammunition for a weapon, or with NO_AMMO_COUNT. */
export const chooseAmmo = (char, weaponId, ammoId) => ({...char, inventory: char.inventory.map(e => (e.id === weaponId ? {...e, ammo: ammoId} : e))});
