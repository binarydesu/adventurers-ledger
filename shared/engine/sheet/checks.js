// What a character adds to a d20 without an attack: saving throws, skills, passive values and initiative. Each value has
// the parts that it is made of, see parts.js.
import {ABILITIES, lc} from "../../util.js";
import {deathSaveCritical} from "../critical-rolls.js";
import {itemParts} from "../items.js";
import {labeled, named as part, proficiencyPart, shownParts, totalOf} from "../parts.js";
import {rollField} from "../proficiency.js";
import {adjustRoll, d20Tags} from "../roll-mods.js";
import {textProficiencies} from "../text-proficiencies.js";
import {coverParts} from "./cover.js";
import {abilityPart, orPrinted} from "./form.js";
import {givenFor} from "./given.js";
import {ruleFor} from "../rule-differences.js";

const has = (effects, field) => effects.find(e => e.rule[field]);
/** What the texts add to a check with an ability, and maybe with a skill. */
export const fromTexts = ({effects, mod, pb}, ability, skill) => effects.map(({rule, named: {name}}) => {
	const numberOf = bonus => (typeof bonus === "function" ? bonus({mod, pb}) : bonus || 0);
	const ofAbility = !rule.checks || rule.checks.includes(ability) ? numberOf(rule.checkBonus) : 0;
	return part(name, ofAbility + (skill && rule.skills?.includes(skill) ? numberOf(rule.skillBonus) : 0));
});
/** Half the proficiency bonus that a text adds to the checks with some abilities, as a part, or null. */
function halfFromText ({pb, effects}, ability) {
	const {rule, named} = effects.find(e => e.rule.halfProficiency && e.rule.checks.includes(ability)) || {};
	return rule ? part(named.name, rule.halfProficiency === "up" ? Math.ceil(pb / 2) : Math.floor(pb / 2)) : null;
}
const PHYSICAL = ["str", "dex", "con"];
/** What counts for every check with an ability, beside the ability and the proficiency bonus. */
export const checkParts = facts => [...itemParts(facts.inventory, "bonusAbilityCheck"), ...facts.modifierParts("check"), ...facts.d20Parts];

/** What the features and the texts add to saving throws: [{saves, part}]. `saves` are the abilities, or undefined for all. */
function saveEffects (facts) {
	const given = givenFor(facts);
	return facts.effects.filter(e => e.rule.saveBonus).map(({rule, named: {name}}) => ({saves: rule.saves, part: part(name, rule.saveBonus(given))}));
}

/** Each ability with a saving throw: {[ability]: {prof, total, parts, dice?}}. */
export function savingThrows (facts) {
	const {abilities, pb, prof, inventory, modifierParts, d20Parts, form} = facts;
	const fromEffects = saveEffects(facts);
	const always = [...itemParts(inventory, "bonusSavingThrow"), ...modifierParts("save"), ...d20Parts];
	return Object.fromEntries(abilities.map(ab => {
		const proficient = prof.saves.has(ab);
		const own = [abilityPart(facts, ab), proficiencyPart(proficient ? pb : 0)];
		const {parts: base, isPrinted} = orPrinted(own, form?.saves.get(ab), facts);
		const bonus = proficient && !isPrinted ? pb : 0;
		const parts = [
			...base, ...always,
			...fromEffects.filter(({saves}) => !saves || saves.includes(ab)).map(e => e.part), ...modifierParts(`save.${ab}`),
			...(ab === "dex" ? coverParts(facts) : []),
		];
		const total = totalOf(parts);
		return [ab, {prof: proficient, total, parts: shownParts(parts), ...rollField(facts, "dice", total, {bonus, times: 1})}];
	}));
}

/** The feature that gives a proficiency in all saving throws. A death save is one of them, and it uses no ability. */
function allSavesFeature ({named}) {
	const isAll = ({kind, grant}) => kind === "save" && ABILITIES.every(ability => grant[ability]);
	return named.find(({feature}) => Array.isArray(feature?.entries) && textProficiencies(feature).grants.some(isAll));
}

/** Whether a feature helps only a conscious character, such as the aura of a paladin. */
function needsConsciousness ({named}, name) {
	const feature = named.find(n => lc(n.name) === lc(name));
	return /\b(?:conscious|incapacitated)\b/i.test(JSON.stringify(feature?.entries || []));
}

/**
 * The death save: {total, parts, dice?, critical}. It uses no ability, but what counts for each saving throw counts here
 * too. `critical` has the lowest number on the d20 with the benefit of a 20, see critical-rolls.js.
 */
export function deathSave (facts) {
	const {pb, effects, inventory, modifierParts, d20Parts} = facts;
	const isAwakeOnly = ({rule, named: {name}}) => rule.conscious || needsConsciousness(facts, name);
	const helping = {...facts, effects: effects.filter(e => !isAwakeOnly(e))};
	const bonus = allSavesFeature(facts) ? pb : 0;
	const parts = [
		proficiencyPart(bonus), ...itemParts(inventory, "bonusSavingThrow"), ...modifierParts("save"), ...d20Parts,
		...saveEffects(helping).filter(({saves}) => !saves).map(e => e.part), ...modifierParts("deathSave"),
		...effects.filter(({rule}) => rule.deathSaveBonus).map(({rule: {deathSaveBonus: bonus}, named: {name}}) => (
			part(name, typeof bonus === "function" ? bonus(facts) : bonus)
		)),
	];
	const total = totalOf(parts);
	return {total, parts: shownParts(parts), critical: deathSaveCritical(facts.effects), ...rollField(facts, "dice", total, {bonus, times: 1})};
}

/** The skills on the sheet. One that is not in the list shows only with a proficiency, a custom modifier or an effect. */
function shownSkills ({char, skills, prof}) {
	const changes = [...(char.customModifiers || []), ...(char.effects || []).flatMap(e => e?.changes || [])];
	const changed = changes.filter(c => String(c?.target).startsWith("skill.")).map(c => skills.find(c.target.slice(6))).filter(Boolean);
	const more = [...new Set([...prof.skills.keys(), ...changed])].filter(skill => !skills.list.includes(skill));
	return more.length ? [...skills.list, ...more].sort() : skills.list;
}

/** The proficiency bonus in a skill as a part. `level` is 1 with a proficiency and 2 with Expertise. */
function skillPart (facts, ability, level) {
	const {pb, effects} = facts;
	if (level) return proficiencyPart(level * pb, level);
	const athlete = PHYSICAL.includes(ability) && has(effects, "remarkableAthlete");
	if (athlete) return part(athlete.named.name, Math.ceil(pb / 2));
	const jack = has(effects, "jackOfAllTrades");
	return jack ? part(jack.named.name, Math.floor(pb / 2)) : halfFromText(facts, ability) || proficiencyPart(0);
}

/** Both rules versions: advantage adds 5 to a passive value, and disadvantage takes 5 away. */
const MODE_OF_PASSIVE = {normal: 0, advantage: 5, disadvantage: -5};

/** The skills: {[skill]: {ability, prof, total, parts, dice?}}. `prof` is 0, 1 or 2. */
export function skillChecks (facts) {
	const {skills, prof, modifierParts, form} = facts;
	const always = checkParts(facts);
	return Object.fromEntries(shownSkills(facts).map(skill => {
		const ability = skills.abilityOf(skill);
		const level = prof.skills.get(skill) || 0;
		const bonus = skillPart(facts, ability, level);
		// A modifier from before a change of the variant has another name of the skill.
		const own = [skill, ...skills.was(skill)].flatMap(name => modifierParts(`skill.${name}`));
		const {parts: base, isPrinted} = orPrinted([abilityPart(facts, ability), bonus], form?.skills.get(skill), facts);
		const parts = [...base, ...always, ...own, ...fromTexts(facts, ability, skill)];
		const total = totalOf(parts);
		const roll = rollField(facts, "dice", total, {bonus: isPrinted ? 0 : bonus.value, times: level || 0.5});
		return [skill, {ability, prof: level, total, parts: shownParts(parts), ...roll}];
	}));
}

/** The passive values: {perception, investigation, insight, parts}. `parts` has the ones of each value. */
export function passiveValues ({effects, rollMods, modifierParts}, skills) {
	const ofFeatures = effects.map(({rule, named: {name}}) => part(name, rule.passive || 0));
	const ofMode = skill => {
		const {mode} = adjustRoll({expression: "1d20", tags: d20Tags.skill(skill, skills[skill].ability)}, rollMods);
		return labeled(mode, MODE_OF_PASSIVE[mode]);
	};
	const partsOf = (skill, more = []) => shownParts([labeled("base", 10), labeled("skill", skills[skill].total), ...more, ofMode(skill)]);
	const parts = {
		perception: partsOf("perception", [...ofFeatures, ...modifierParts("passive.perception")]),
		investigation: partsOf("investigation", ofFeatures),
		insight: partsOf("insight"),
	};
	return {...Object.fromEntries(Object.entries(parts).map(([skill, list]) => [skill, totalOf(list)])), parts};
}

/**
 * Half the proficiency bonus for a check without a skill, from the 2014 Jack of All Trades or a text. The one of 2024
 * needs a skill.
 */
export function halfWithoutSkill (facts, ability) {
	const {ruleset, pb, effects} = facts;
	const jack = ruleFor(ruleset, "jackCountsWithoutSkill") && has(effects, "jackOfAllTrades");
	return jack ? part(jack.named.name, Math.floor(pb / 2)) : halfFromText(facts, ability) || proficiencyPart(0);
}

/** The initiative: {initiative, initiativeParts, initiativeDice?}. */
export function initiativeRoll (facts) {
	const {mod, pb, totalLevel, effects, inventory, modifierParts, effectParts, d20Parts, form} = facts;
	const fromFeatures = bonus => effects.filter(e => e.rule.initiative)
		.map(({rule, named: {name}}) => part(name, rule.initiative({mod, pb: bonus, totalLevel})));
	const features = fromFeatures(pb);
	const athlete = has(effects, "remarkableAthlete");
	const half = athlete ? part(athlete.named.name, Math.ceil(pb / 2)) : halfWithoutSkill(facts, "dex");
	// Initiative is a Dexterity check, so an effect and an item bonus on checks count too.
	const ofChecks = [...effectParts("check"), ...itemParts(inventory, "bonusAbilityCheck"), ...fromTexts(facts, "dex")];
	const {parts: base, isPrinted} = orPrinted([abilityPart(facts, "dex"), half], form?.initiative, facts);
	const parts = [...base, ...features, ...ofChecks, ...modifierParts("initiative"), ...d20Parts];
	const initiative = totalOf(parts);
	// What the features add less without a proficiency bonus is the bonus that they give, for example with Alert.
	const proficiency = totalOf(features) - totalOf(fromFeatures(0));
	const dice = [{bonus: proficiency, times: proficiency / pb}, {bonus: isPrinted ? 0 : half.value, times: 0.5}];
	return {initiative, initiativeParts: shownParts(parts), ...rollField(facts, "initiativeDice", initiative, ...dice)};
}

/** A check with a spellcasting ability, for a scroll: {bonus, dice?}. It uses no skill. */
export function castingCheck (facts, ability) {
	const {inventory, modifierParts, d20Parts} = facts;
	const half = halfWithoutSkill(facts, ability);
	const ofItems = [...itemParts(inventory, "bonusAbilityCheck"), ...fromTexts(facts, ability)];
	const bonus = totalOf([abilityPart(facts, ability), half, ...ofItems, ...modifierParts("check"), ...d20Parts]);
	return {bonus, ...rollField(facts, "dice", bonus, {bonus: half.value, times: 0.5})};
}
