// The attacks: one row for each weapon in hand, one for each natural weapon, and the unarmed strike.
import {martialArtsDie} from "../class-table.js";
import {weaponAmmo} from "../consumables.js";
import {isArmor, isShield, isWeapon, itemBonus, itemLabel, itemTypeCode, propertyCodes, ruleNames} from "../items.js";
import {naturalWeapons, unarmedDice} from "../natural-weapons.js";
import {clampInt} from "../numbers.js";
import {rollField} from "../proficiency.js";
import {masteryNames} from "../weapon-mastery.js";
import {isProficientWeapon} from "../weapon-proficiency.js";
import {lc} from "../../util.js";

const ARCHERY_BONUS = 2;
const LONG_LIMBS = 5;

/** "1d8" with the modifier 3 is "1d8+3". */
function withMod (die, mod) {
	if (!mod) return die;
	return `${die}${mod > 0 ? "+" : "-"}${Math.abs(mod)}`;
}

function averageOf (die) {
	const m = /^(\d*)d(\d+)$/.exec(String(die));
	return m ? (Number(m[1] || 1) * (Number(m[2]) + 1)) / 2 : 0;
}

/** What the character has for all attacks: the features, and the numbers that add to each roll. */
function fightingStyle ({named, effects, classes, inventory, ruleset, modifier, d20Penalty}) {
	const equipped = inventory.filter(i => i.entry.equipped);
	const isArmored = equipped.some(({item}) => isArmor(item) || isShield(item));
	const knows = name => named.some(n => lc(n.name) === name);
	const isLight = item => isWeapon(item) && propertyCodes(item).includes("L") && (ruleset === "2024" || itemTypeCode(item) === "M");
	return {
		martialArts: isArmored ? null : classes.map(({cls, level}) => martialArtsDie(cls, level)).find(Boolean) || null,
		lightWeapons: equipped.filter(({item}) => isLight(item)).map(i => i.entry),
		hasArchery: effects.some(e => e.rule.rangedAttack),
		hasDueling: effects.some(e => e.rule.note === "dueling"),
		hasTwoWeaponFighting: knows("two-weapon fighting"),
		thrownBonus: effects.reduce((n, e) => n + (e.rule.thrownDamage || 0), 0),
		reach: 5 + (knows("long-limbed") ? LONG_LIMBS : 0),
		toHit: modifier("attack") + d20Penalty,
		damage: modifier("damage"),
	};
}

function isMonkWeapon (item, properties, ruleset) {
	if (itemTypeCode(item) !== "M") return false;
	const [isSimple, isMartial] = [item.weaponCategory === "simple", item.weaponCategory === "martial"];
	if (ruleset === "2024") return isSimple || (isMartial && properties.includes("L"));
	return (isSimple && !properties.includes("2H") && !properties.includes("H")) || ruleNames(item).includes("shortsword");
}

/**
 * The damage of a weapon with its bonus: {damage, versatile, thrownDamage, offhand}, each null when it does not apply. A
 * monk weapon uses the martial arts die (`monkDie`) when it is better, in one hand and in two hands.
 */
function weaponDamage ({entry, item}, {bonus, abilityBonus, monkDie, isRanged, isThrown}, style) {
	const betterDie = die => (monkDie && die && averageOf(monkDie) > averageOf(die) ? monkDie : die || null);
	const die = betterDie(item.dmg1);
	const twoHanded = betterDie(item.dmg2);
	const hasSecondWeapon = style.lightWeapons.length > 1 || clampInt(entry.qty, 0, 9999, 1) > 1;
	const isInOffhand = style.lightWeapons.includes(entry) && hasSecondWeapon;
	return {
		damage: die ? withMod(die, bonus) : null,
		versatile: twoHanded ? withMod(twoHanded, bonus) : null,
		// A melee weapon with the Thrown property gets Thrown Weapon Fighting only when thrown.
		thrownDamage: die && isThrown && !isRanged && style.thrownBonus ? withMod(die, bonus + style.thrownBonus) : null,
		// A second light weapon in the other hand: its damage gets no ability bonus without the fighting style.
		offhand: die && isInOffhand ? withMod(die, bonus - (style.hasTwoWeaponFighting ? 0 : Math.max(0, abilityBonus))) : null,
	};
}

/** The chosen kind counts for each of its weapons, also for a magic weapon made from one of them. */
function masteryOf (item, {idx, mastery}) {
	const base = item._baseKey ? idx.baseitems.get(item._baseKey) : null;
	const isChosen = (!item.custom && mastery.has(item)) || (base && mastery.has(base));
	return isChosen ? masteryNames(item) : [];
}

function weaponAttack (facts, style, {entry, item, active}) {
	const {mod, pb, prof, ruleset, inventory} = facts;
	const properties = propertyCodes(item);
	const isRanged = itemTypeCode(item) === "R";
	const isThrown = properties.includes("T");
	const monkDie = isMonkWeapon(item, properties, ruleset) ? style.martialArts : null;
	let ability = isRanged ? "dex" : "str";
	if (properties.includes("F") || monkDie) ability = mod.dex > mod.str ? "dex" : "str";

	const proficient = isProficientWeapon(prof, item);
	const bonusOf = prop => (active ? itemBonus(item, "bonusWeapon") + itemBonus(item, prop) : 0);
	const archery = style.hasArchery && isRanged ? ARCHERY_BONUS : 0;
	const toHit = mod[ability] + (proficient ? pb : 0) + bonusOf("bonusWeaponAttack") + archery + style.toHit;
	const bonus = mod[ability] + bonusOf("bonusWeaponDamage") + style.damage + (isThrown && isRanged ? style.thrownBonus : 0);
	return {
		id: entry.id,
		name: itemLabel(item),
		ability,
		proficient,
		toHit,
		...rollField(facts, "toHitDice", toHit, {bonus: proficient ? pb : 0, times: 1}),
		...weaponDamage({entry, item}, {bonus, abilityBonus: mod[ability], monkDie, isRanged, isThrown}, style),
		damageType: item.dmgType || null,
		...(active && item.extraDamage ? {extra: item.extraDamage} : {}),
		range: item.range || null,
		reach: isRanged ? null : style.reach + (properties.includes("R") ? 5 : 0),
		properties,
		mastery: masteryOf(item, facts),
		duelingApplies: style.hasDueling && !isRanged && !properties.includes("2H"),
		// The item key, so the sheet can open the item details.
		ref: entry.ref || null,
		// An own item and a magic form have no key, so the item itself.
		...(entry.ref ? {} : {item}),
		ammo: weaponAmmo(entry, item, inventory),
	};
}

/** What an unarmed strike has from features: the ability for its rolls, and the best die, or undefined for no die. */
function strikeValues ({mod, textEffects}, style, {ownDice, canUseDex = false}) {
	const fromText = textEffects.find(e => e.unarmed)?.unarmed || null;
	const ability = (canUseDex || style.martialArts || fromText?.dex) && mod.dex > mod.str ? "dex" : "str";
	const [die] = [...ownDice, style.martialArts, fromText?.die].filter(Boolean).sort((a, b) => averageOf(b) - averageOf(a));
	return {ability, die};
}

/** What the rows of the unarmed strike and of a natural weapon have in common. The character is always proficient. */
function bodyAttack (facts, style, ability) {
	const {mod, pb} = facts;
	const toHit = mod[ability] + pb + style.toHit;
	return {
		ability,
		proficient: true,
		toHit,
		...rollField(facts, "toHitDice", toHit, {bonus: pb, times: 1}),
		reach: style.reach,
		properties: [],
		mastery: [],
	};
}

function naturalAttack (facts, style, weapon) {
	const {ability, die} = weapon.unarmed ? strikeValues(facts, style, {ownDice: [weapon.die], canUseDex: weapon.dex}) : weapon;
	return {
		...bodyAttack(facts, style, ability),
		id: `natural:${lc(weapon.name)}`,
		name: weapon.name,
		damage: withMod(die, facts.mod[ability] + style.damage),
		damageType: weapon.type,
		natural: true,
		feature: weapon.feature,
	};
}

function unarmedStrike (facts, style) {
	const {mod} = facts;
	const {ability, die} = strikeValues(facts, style, {ownDice: unarmedDice(facts.named)});
	return {
		...bodyAttack(facts, style, ability),
		id: "unarmed",
		name: "Unarmed Strike",
		damage: die ? withMod(die, mod[ability] + style.damage) : String(Math.max(1, 1 + mod.str + style.damage)),
		damageType: "B",
		unarmed: true,
	};
}

/** The rows of all attacks: weapons, natural weapons, unarmed strike. Without a weapon in hand, each weapon of the inventory has a row. */
export function attackRows (facts) {
	const style = fightingStyle(facts);
	const weapons = facts.inventory.filter(i => isWeapon(i.item));
	const inHand = weapons.filter(i => i.entry.equipped);
	const rows = (inHand.length ? inHand : weapons).map(weapon => weaponAttack(facts, style, weapon));
	const natural = naturalWeapons(facts.named).map(weapon => naturalAttack(facts, style, weapon));
	return [...rows, ...natural, unarmedStrike(facts, style)];
}
