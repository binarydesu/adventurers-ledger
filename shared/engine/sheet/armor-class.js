// The armor class: worn armor, the features that replace it, natural armor, and what adds to each of them. The highest
// way counts, and the sheet shows the others too.
import {AC_FORMULAS, NATURAL_ARMOR_TRAITS, NO_ARMOR_ITEMS, matchesRule} from "../curated.js";
import {isArmor, isShield, isWeapon, itemBonus, itemTypeCode, propertyCodes, ruleNames} from "../items.js";
import {itemValues} from "../item-values.js";
import {naturalArmorBonus, parseNaturalArmor} from "../natural-armor.js";
import {sum} from "../numbers.js";
import {lc} from "../../util.js";

const ARMOR_KINDS = {__proto__: null, LA: "light", MA: "medium", HA: "heavy"};
/** The most that Dexterity adds to medium armor. */
const MEDIUM_DEX = 2;

/**
 * The worn armor and the shield, and what the shield and the other items add. In the 2024 rules, a shield without training
 * raises the armor class only by its magic. In the 2014 rules, it counts, and the character has other disadvantages.
 */
function wornGear ({inventory, prof, ruleset}) {
	const equipped = inventory.filter(i => i.entry.equipped);
	const armor = equipped.find(i => isArmor(i.item));
	const shield = equipped.find(i => isShield(i.item));
	const others = equipped.filter(i => i !== armor && i !== shield && i.active)
		.filter(i => !(NO_ARMOR_ITEMS.has(lc(i.item.name)) && (armor || shield)));
	const canUse = ruleset !== "2024" || prof.armor.has("shield");
	const shieldBonus = shield ? (canUse ? Number(shield.item.ac) || 2 : 0) + (shield.active ? itemBonus(shield.item, "bonusAc") : 0) : 0;
	return {armor, shield, bonus: shieldBonus + sum(others.map(i => itemBonus(i.item, "bonusAc")))};
}

/**
 * What the traits of the species say: `shells` are own ways to compute the armor class, and `bonus` adds to every way.
 */
function naturalArmor (named, armor) {
	const traits = named.filter(n => n.origin === "species" && (n.feature.traitOption || NATURAL_ARMOR_TRAITS.includes(lc(n.name))));
	const heavy = armor && itemTypeCode(armor.item) === "HA";
	const counts = b => b && !(armor && b.noArmor) && !(heavy && b.noHeavy);
	return {
		shells: traits.map(n => ({name: n.name, ...parseNaturalArmor(n.feature.entries)})).filter(shell => shell.base),
		bonus: sum(traits.map(n => naturalArmorBonus(n.feature.entries)).filter(counts).map(b => b.bonus)),
	};
}

function wornArmorValue ({item, active}, {mod, effects}) {
	const caps = effects.map(e => e.rule.mediumArmorDexCap).filter(Boolean);
	const type = itemTypeCode(item);
	let dex = 0;
	if (type === "LA") dex = mod.dex;
	if (type === "MA") dex = Math.min(mod.dex, Math.max(MEDIUM_DEX, ...caps));
	return (Number(item.ac) || 10) + (active ? itemBonus(item, "bonusAc") : 0) + dex;
}

/** The ways of the rules without armor: [{label, value}], with the value before shield and bonuses. */
function unarmoredWays ({mod, withUses, textEffects, ruleset}, shield) {
	const ways = [{label: "unarmored", value: 10 + mod.dex}];
	// Nobody gets "Unarmored Defense" again from another class. The features stand in the order of the levels.
	const isDefense = n => lc(n.name) === "unarmored defense";
	const named = withUses.filter(n => !n.feature.state || n.feature.state === "unarmored");
	const firstDefense = named.find(n => n.origin === "class" && isDefense(n));
	const add = (label, {base, abilities, shield: allowsShield}) => {
		if (!shield || allowsShield) ways.push({label, value: base + sum(abilities.map(ab => mod[ab]))});
	};
	const isSecond = ({name, classKey}) => lc(name) === "unarmored defense" && classKey && classKey !== firstDefense?.classKey;
	const fromTexts = textEffects.filter(e => e.armorClass);
	for (const {name, armorClass: formula} of fromTexts.filter(e => !isSecond(e))) add(name, formula);
	// The text of a feature counts before its row.
	const hasText = n => fromTexts.some(e => lc(e.name) === lc(n.name) && e.classKey === n.classKey);
	for (const rule of AC_FORMULAS) {
		const feature = named.find(n => matchesRule(rule, {name: n.name, cls: n.cls, ruleset, origin: n.origin}));
		if (!feature || (isDefense(feature) && feature !== firstDefense) || hasText(feature)) continue;
		add(rule.feature, rule);
	}
	return ways;
}

/** Whether a character has a melee weapon in each hand. A weapon that needs both hands is not one of them. */
function hasTwoWeapons (equipped) {
	const melee = equipped.filter(({item}) => isWeapon(item) && itemTypeCode(item) !== "R" && !propertyCodes(item).includes("2H"));
	return !equipped.some(({item}) => isShield(item)) && sum(melee.map(({entry}) => Number(entry.qty) || 1)) > 1;
}

/** A check for the rules with a bonus to the armor class: what the character has to wear or to hold for one. */
function effectCheck ({inventory}, armor) {
	const equipped = inventory.filter(i => i.entry.equipped);
	const kind = armor && ARMOR_KINDS[itemTypeCode(armor.item)];
	return ({requiresArmor, requiresWeapon}, inArmor) => {
		if (requiresArmor && (!inArmor || (requiresArmor !== true && requiresArmor !== kind))) return false;
		if (requiresWeapon === "two") return hasTwoWeapons(equipped);
		return !requiresWeapon || equipped.some(({item}) => isWeapon(item) && ruleNames(item).includes(requiresWeapon));
	};
}

function armorWarnings ({armor, shield}, forbiddenBy, {prof, ruleset}) {
	const warnings = [];
	if (forbiddenBy) warnings.push({key: "warn.armorForbidden", params: {name: forbiddenBy.name, item: armor.item.name}});
	if (armor && !armor.item.grantsProficiency && !itemValues(armor.item).canUse && !prof.armor.has(ARMOR_KINDS[itemTypeCode(armor.item)])) {
		warnings.push({key: "warn.armorProficiency", params: {item: armor.item.name}});
	}
	if (shield && !prof.armor.has("shield")) warnings.push({key: ruleset === "2024" ? "warn.shieldNoTraining" : "warn.shieldProficiency", params: {}});
	return warnings;
}

/** The armor class for the sheet, and the notes for the player: {ac: {value, label, candidates, armor, shield}, warnings}. */
export function armorClass (facts) {
	const {mod, named, effects, modifier} = facts;
	const gear = wornGear(facts);
	const {armor, shield} = gear;
	const natural = naturalArmor(named, armor);
	// The text of a shell can leave worn armor without a benefit. Then only the shell counts.
	const instead = armor ? natural.shells.find(shell => shell.wornArmor) : null;

	const always = gear.bonus + natural.bonus + modifier("ac");
	const counts = effectCheck(facts, armor);
	const bonusOf = ({ac = 0, acBonus}) => ac + (acBonus ? acBonus({mod, pb: facts.pb}) : 0);
	const fromEffects = inArmor => sum(effects.filter(({rule}) => counts(rule, inArmor)).map(({rule}) => bonusOf(rule)));
	const withBonuses = (ways, inArmor) => ways.map(({label, value}) => ({label, value: value + always + fromEffects(inArmor)}));

	let ways = armor ? [{label: armor.item.name, value: wornArmorValue(armor, facts)}] : unarmoredWays(facts, shield);
	if (instead) ways = [];
	// Some natural armor also counts beside worn armor. An effect that needs armor does not raise it.
	const shells = natural.shells.filter(shell => !armor || shell.overArmor || shell.wornArmor)
		.map(shell => ({label: shell.name, value: shell.base + (shell.ability ? mod[shell.ability] : 0)}));
	const candidates = [...withBonuses(ways, Boolean(armor)), ...withBonuses(shells, false)];
	const atLeast = Math.max(0, ...effects.map(({rule}) => rule.acAtLeast || 0));
	for (const way of candidates) way.value = Math.max(way.value, atLeast);
	candidates.sort((a, b) => b.value - a.value);
	const [{value, label}] = candidates;
	return {
		ac: {value, label, candidates, armor: armor?.item.name || null, shield: Boolean(shield)},
		warnings: armorWarnings(gear, instead?.wornArmor === "forbidden" ? instead : null, facts),
	};
}
