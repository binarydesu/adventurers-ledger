// The attacks of the sheet that belong to no item of the inventory: natural weapons, the unarmed strike and what a
// feature creates. Foundry has weapons for them. A feature that attacks in its own way, such as a bite with a bonus
// action, gets the attack itself.

import {timeWords} from "../engine/attack-time.js";
import {WEAPON_PROPERTIES} from "./inventory-items.js";
import {slug} from "./item-documents.js";
import {attackPicture} from "./pictures.js";
import {DMG_TYPE_CODES, lc} from "../util.js";

/** The type of an action in the action list -> the type of an activation in Foundry. */
const ACTIVATIONS = new Map([["action", "action"], ["bonus", "bonus"], ["reaction", "reaction"]]);

/**
 * The damage of an attack: the die, and "@mod", which Foundry replaces with the ability modifier of the attack. "1d6+3" is
 * the die 1d6. Foundry adds the modifier by itself only to some of these attacks, and never twice. `damageAbility` is there
 * when the damage uses another ability than the attack roll, and it is null for none.
 */
function damagePart ({ability, damageAbility = ability, damage, damageType, magic}) {
	const type = DMG_TYPE_CODES[damageType] || damageType;
	const types = type ? [type] : [];
	const die = /^(\d+)d(\d+)/.exec(damage || "");
	const mod = damageAbility === ability ? "@mod" : damageAbility && `@abilities.${damageAbility}.mod`;
	const bonus = [mod, magic?.damage].filter(Boolean).join(" + ");
	if (die) return {number: Number(die[1]), denomination: Number(die[2]), bonus, types, custom: {enabled: false, formula: ""}};
	return {number: null, denomination: null, bonus: "", types, custom: {enabled: true, formula: `1 + ${mod || 0}`}};
}

/** The range of an attack: {reach, value, long}, each null when it does not apply. "20/60" has a long range. */
function rangeOf ({reach, range}) {
	const [value, long] = String(range || "").split("/").map(n => Number(n) || null);
	return {reach: reach || null, value, long: long ?? null};
}

/** The kind of an attack in Foundry. */
function classificationOf ({unarmed, isSpell}) {
	if (isSpell) return "spell";
	return unarmed ? "unarmed" : "weapon";
}

/** An activity of the type "attack", as `system.activities` has it. */
function attackActivity (documents, attack, {seed, activation, damage, usesItem = false}) {
	const _id = documents.makeId(`activity|${seed}`);
	return {[_id]: {
		_id,
		type: "attack",
		activation: {type: activation, value: 1, condition: attack.when ? timeWords(attack.when) : "", override: false},
		attack: {
			ability: attack.ability, bonus: attack.magic?.attack ? String(attack.magic.attack) : "", critical: {threshold: null}, flat: false,
			type: {value: attack.reach ? "melee" : "ranged", classification: classificationOf(attack)},
		},
		consumption: {targets: usesItem ? [{type: "itemUses", target: "", value: "1", scaling: {mode: "", formula: ""}}] : []},
		damage,
		range: {value: String(attack.reach || rangeOf(attack).value || 5), units: "ft", special: "", override: true},
	}};
}

function addWeapon (documents, attack) {
	const seed = `attack|${attack.id}`;
	documents.add({
		type: "weapon",
		name: attack.name,
		img: attackPicture(attack),
		system: {
			identifier: slug(attack.name),
			description: {value: "", chat: ""},
			source: documents.sourceOf(null),
			quantity: 1,
			weight: {value: 0, units: "lb"},
			price: {value: 0, denomination: "gp"},
			equipped: true,
			type: {value: "natural", baseItem: ""},
			proficient: attack.proficient ? 1 : 0,
			properties: [...new Set((attack.properties || []).map(code => WEAPON_PROPERTIES[code]).filter(Boolean))],
			damage: {base: damagePart(attack), ...(attack.versatile ? {versatile: damagePart({...attack, damage: attack.versatile})} : {})},
			range: {...rangeOf(attack), units: "ft"},
			activities: attackActivity(documents, attack, {
				seed, activation: attack.action || "action", damage: {critical: {bonus: ""}, includeBase: true, parts: []},
			}),
		},
		flags: {attack: true},
		seed,
	});
}

/** Call this after the features and their uses are there. */
export function addAttacks (documents, {char, sheet}) {
	const carried = new Set((char.inventory || []).map(entry => entry.id));
	for (const attack of sheet.attacks) if (!carried.has(attack.id)) addWeapon(documents, attack);

	for (const {type, name, from, source, attack, uses} of [...sheet.actions.rows, ...sheet.actions.more]) {
		if (!attack || !ACTIVATIONS.has(type)) continue;
		const feature = documents.items.find(item => item.type === "feat" && lc(item.name) === lc(from || name) && documents.flagsOf(item).source === source);
		if (!feature) continue;
		// The item of a feature has no damage of its own, so the activity has all of it.
		const damage = {critical: {bonus: ""}, includeBase: false, parts: [damagePart(attack)]};
		const activity = attackActivity(documents, attack, {
			seed: `row|${attack.id}`, activation: ACTIVATIONS.get(type), damage, usesItem: Boolean(feature.system.uses?.max && uses?.length),
		});
		feature.system.activities = {...feature.system.activities, ...activity};
	}
}
