// The armor class: worn armor, the features that replace it, natural armor, and what adds to each of them. The highest
// way counts, and the sheet shows the others too.
import {AC_FORMULAS, matchesRule} from "../curated.js";
import {ARMOR_KINDS, lacksTraining} from "../gear-rules.js";
import {forbiddenForBonus} from "../item-limits.js";
import {isArmor, isShield, isWeapon, itemBonus, itemLabel, itemTypeCode, propertyCodes, ruleNames} from "../items.js";
import {sum} from "../numbers.js";
import {coverParts} from "./cover.js";
import {formArmor} from "./form.js";
import {givenFor} from "./given.js";
import {labeled, named as part, shownParts, totalOf} from "../parts.js";
import {lc} from "../../util.js";
import {ruleFor} from "../rule-differences.js";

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
	const isForbidden = ({item}) => {
		const without = forbiddenForBonus(item);
		return Boolean(without && ((armor && without.armor) || (shield && without.shield)));
	};
	const others = equipped.filter(i => i !== armor && i !== shield && i.active && !isForbidden(i));
	const canUse = ruleFor(ruleset, "untrainedShield").givesArmorClass || prof.armor.has("shield");
	const shieldBonus = shield ? (canUse ? Number(shield.item.ac) || 2 : 0) + (shield.active ? itemBonus(shield.item, "bonusAc") : 0) : 0;
	const parts = [part(shield ? itemLabel(shield.item) : null, shieldBonus), ...others.map(({item}) => part(itemLabel(item), itemBonus(item, "bonusAc")))];
	return {armor, shield, parts};
}

function wornArmorValue ({item, active}, {mod, effects}) {
	const caps = effects.map(e => e.rule.mediumArmorDexCap).filter(Boolean);
	const type = itemTypeCode(item);
	// The data has the most that the armor itself allows. null: "you can apply your full Dexterity modifier".
	const own = item.dexterityMax === null ? Infinity : Number(item.dexterityMax) || 0;
	// A variant such as "the maximum increases by 1" is for medium armor. Only some light armor of a partner book has a maximum.
	const isLightWithMax = own > 0 && !item._variantKey;
	let dex = 0;
	if (type === "LA") dex = isLightWithMax ? Math.min(mod.dex, own) : mod.dex;
	if (type === "MA") dex = Math.min(mod.dex, Math.max(own || MEDIUM_DEX, ...caps));
	return (Number(item.ac) || 10) + (active ? itemBonus(item, "bonusAc") : 0) + dex;
}

/** `most` is the most that each modifier can add. */
const wayOf = (label, {base, abilities, most = Infinity}, mod) => ({label, value: base + sum(abilities.map(ability => Math.min(mod[ability], most)))});

/** The ways of the rules without armor: [{label, value}], with the value before shield and bonuses. A form has its own way. */
function unarmoredWays (facts, shield) {
	const {form, mod, withUses, textEffects, ruleset} = facts;
	const ways = [form ? formArmor(facts) : {label: "unarmored", value: 10 + mod.dex}];
	// Nobody gets "Unarmored Defense" again from another class. The features stand in the order of the levels.
	const isDefense = n => lc(n.name) === "unarmored defense";
	const named = withUses.filter(n => !n.feature.state || n.feature.state === "unarmored");
	const firstDefense = named.find(n => n.origin === "class" && isDefense(n));
	const add = (label, way) => {
		if (!shield || way.shield) ways.push(wayOf(label, way, mod));
	};
	const isSecond = ({name, classKey}) => lc(name) === "unarmored defense" && classKey && classKey !== firstDefense?.classKey;
	const fromTexts = textEffects.filter(e => e.armorClass && !(form && e.isSpecies));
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
	return ({noArmor, noHeavy, notIn, noShield, requiresArmor, requiresWeapon}, inArmor) => {
		if (notIn?.includes(kind) || (noShield && equipped.some(({item}) => isShield(item)))) return false;
		if ((noArmor && (armor || inArmor)) || (noHeavy && kind === "heavy")) return false;
		if (requiresArmor && (!inArmor || (requiresArmor !== true && requiresArmor !== kind))) return false;
		if (requiresWeapon === "two") return hasTwoWeapons(equipped);
		return !requiresWeapon || equipped.some(({item}) => isWeapon(item) && ruleNames(item).includes(requiresWeapon));
	};
}

function armorWarnings (gear, forbiddenBy, {prof, ruleset}) {
	const {armor} = gear;
	const lacks = lacksTraining(gear, prof);
	const warnings = [];
	if (forbiddenBy) warnings.push({key: "warn.armorForbidden", params: {name: forbiddenBy.name, item: armor.item.name}});
	if (lacks.armor) warnings.push({key: "warn.armorProficiency", params: {item: armor.item.name}});
	if (lacks.shield) warnings.push({key: ruleFor(ruleset, "untrainedShield").warning, params: {}});
	return warnings;
}

/**
 * The armor class for the sheet, and the notes for the player: {ac: {value, label, parts, candidates, armor, shield}, warnings}.
 * `parts` are the ones of the way that counts, and the first one has the name of the way.
 */
export function armorClass (facts) {
	const {mod, effects, modifierParts} = facts;
	const given = givenFor(facts);
	const gear = wornGear(facts);
	const {armor, shield} = gear;
	// Some natural armor also counts beside worn armor, and some leaves worn armor without a benefit.
	const shells = armor ? facts.textEffects.filter(({armorClass: way}) => way?.overArmor || way?.wornArmor) : [];
	const instead = shells.find(shell => shell.armorClass.wornArmor);

	const always = [...gear.parts, ...modifierParts("ac"), ...coverParts(facts)];
	const counts = effectCheck(facts, armor);
	const bonusOf = ({ac = 0, acBonus}) => ac + (acBonus ? acBonus(given) : 0);
	const fromEffects = inArmor => effects.filter(({rule}) => counts(rule, inArmor)).map(({rule, named: {name}}) => part(name, bonusOf(rule)));
	const withBonuses = (ways, inArmor) => ways.map(({label, value}) => {
		const parts = [label === "unarmored" ? labeled(label, value) : part(label, value), ...always, ...fromEffects(inArmor)];
		return {label, value: totalOf(parts), parts};
	});

	const worn = armor && !instead ? [{label: armor.item.name, value: wornArmorValue(armor, facts)}] : [];
	// An effect that needs armor does not raise the ways without it.
	const bare = armor ? shells.map(({name, armorClass: way}) => wayOf(name, way, mod)) : unarmoredWays(facts, shield);
	const candidates = [...withBonuses(worn, true), ...withBonuses(bare, false)];
	for (const {rule, named: {name}} of effects.filter(e => e.rule.acAtLeast)) {
		for (const way of candidates.filter(({value}) => value < rule.acAtLeast)) {
			way.parts.push(part(name, rule.acAtLeast - way.value));
			way.value = rule.acAtLeast;
		}
	}
	candidates.sort((a, b) => b.value - a.value);
	const [{value, label, parts}] = candidates;
	return {
		ac: {
			value, label, parts: shownParts(parts), candidates: candidates.map(way => ({label: way.label, value: way.value})),
			armor: armor?.item.name || null, shield: Boolean(shield),
		},
		warnings: armorWarnings(gear, instead?.armorClass.wornArmor === "forbidden" ? instead : null, facts),
	};
}
