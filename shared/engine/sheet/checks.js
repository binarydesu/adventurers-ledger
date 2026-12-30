// What a character adds to a d20 without an attack: saving throws, skills, passive values and initiative.
import {rollField} from "../proficiency.js";
import {adjustRoll, effectValues, rollMods} from "../roll-mods.js";
import {activeItemBonus} from "../items.js";
import {sum} from "../numbers.js";

const has = (effects, field) => effects.some(e => e.rule[field]);
/** What the texts add to a check with an ability, and maybe with a skill. */
const fromTexts = ({effects}, ability, skill) => sum(effects.map(({rule}) => {
	const ofAbility = !rule.checks || rule.checks.includes(ability) ? rule.checkBonus || 0 : 0;
	return ofAbility + (skill && rule.skills?.includes(skill) ? rule.skillBonus : 0);
}));
const PHYSICAL = ["str", "dex", "con"];

/** Each ability with a saving throw: {[ability]: {prof, total, dice?}}. */
export function savingThrows (facts) {
	const {abilities, mod, pb, totalLevel, attunedCount, prof, effects, inventory, modifier, d20Penalty} = facts;
	const rules = effects.map(e => e.rule).filter(rule => rule.saveBonus);
	const given = {mod, pb, totalLevel, attuned: attunedCount};
	const fromEffects = ab => sum(rules.filter(rule => !rule.saves || rule.saves.includes(ab)).map(rule => rule.saveBonus(given)));
	const always = activeItemBonus(inventory, "bonusSavingThrow") + modifier("save") + d20Penalty;
	return Object.fromEntries(abilities.map(ab => {
		const proficient = prof.saves.has(ab);
		const bonus = proficient ? pb : 0;
		const total = mod[ab] + bonus + always + fromEffects(ab) + modifier(`save.${ab}`);
		return [ab, {prof: proficient, total, ...rollField(facts, "dice", total, {bonus, times: 1})}];
	}));
}

/** The skills on the sheet. One that is not in the list shows only with a proficiency, a custom modifier or an effect. */
function shownSkills ({char, skills, prof}) {
	const changes = [...(char.customModifiers || []), ...(char.effects || []).flatMap(e => e?.changes || [])];
	const changed = changes.filter(c => String(c?.target).startsWith("skill.")).map(c => skills.find(c.target.slice(6))).filter(Boolean);
	const more = [...new Set([...prof.skills.keys(), ...changed])].filter(skill => !skills.list.includes(skill));
	return more.length ? [...skills.list, ...more].sort() : skills.list;
}

/** The proficiency bonus in a skill. `level` is 1 with a proficiency and 2 with Expertise. */
function skillBonus ({pb, effects}, ability, level) {
	if (level) return level * pb;
	if (has(effects, "remarkableAthlete") && PHYSICAL.includes(ability)) return Math.ceil(pb / 2);
	return has(effects, "jackOfAllTrades") ? Math.floor(pb / 2) : 0;
}

/** Both rules versions: advantage adds 5 to a passive value, and disadvantage takes 5 away. */
const MODE_OF_PASSIVE = {normal: 0, advantage: 5, disadvantage: -5};

/** The skills: {[skill]: {ability, prof, total, dice?}}. `prof` is 0, 1 or 2. */
export function skillChecks (facts) {
	const {mod, skills, prof, inventory, modifier, d20Penalty} = facts;
	const always = activeItemBonus(inventory, "bonusAbilityCheck") + modifier("check") + d20Penalty;
	return Object.fromEntries(shownSkills(facts).map(skill => {
		const ability = skills.abilityOf(skill);
		const level = prof.skills.get(skill) || 0;
		const bonus = skillBonus(facts, ability, level);
		// A modifier from before a change of the variant has another name of the skill.
		const own = sum([skill, ...skills.was(skill)].map(name => modifier(`skill.${name}`)));
		const total = mod[ability] + bonus + always + own + fromTexts(facts, ability, skill);
		return [skill, {ability, prof: level, total, ...rollField(facts, "dice", total, {bonus, times: level || 0.5})}];
	}));
}

export function passiveValues ({effects, activeEffects, conditionRules, modifier}, skills) {
	const bonus = sum(effects.map(e => e.rule.passive || 0));
	const mods = rollMods(activeEffects, conditionRules);
	const ofMode = skill => MODE_OF_PASSIVE[adjustRoll({expression: "1d20", tags: ["check", `check.${skills[skill].ability}`, `skill.${skill}`]}, mods).mode];
	return {
		perception: 10 + skills.perception.total + bonus + ofMode("perception") + modifier("passive.perception"),
		investigation: 10 + skills.investigation.total + bonus + ofMode("investigation"),
		insight: 10 + skills.insight.total + ofMode("insight"),
	};
}

/** Half the proficiency bonus of the 2014 Jack of All Trades for a check without a skill. The one of 2024 needs a skill. */
const jackWithoutSkill = ({ruleset, pb, effects}) => (ruleset === "2014" && has(effects, "jackOfAllTrades") ? Math.floor(pb / 2) : 0);

/** The initiative: {initiative, initiativeDice?}. */
export function initiativeRoll (facts) {
	const {mod, pb, totalLevel, effects, activeEffects, inventory, modifier, d20Penalty} = facts;
	const fromFeatures = bonus => sum(effects.filter(e => e.rule.initiative).map(e => e.rule.initiative({mod, pb: bonus, totalLevel})));
	const features = fromFeatures(pb);
	const half = has(effects, "remarkableAthlete") ? Math.ceil(pb / 2) : jackWithoutSkill(facts);
	// Initiative is a Dexterity check, so an effect and an item bonus on checks count too.
	const ofChecks = sum(effectValues(activeEffects, "check")) + activeItemBonus(inventory, "bonusAbilityCheck") + fromTexts(facts, "dex");
	const initiative = mod.dex + features + half + ofChecks + modifier("initiative") + d20Penalty;
	// What the features add less without a proficiency bonus is the bonus that they give, for example with Alert.
	const proficiency = features - fromFeatures(0);
	const parts = [{bonus: proficiency, times: proficiency / pb}, {bonus: half, times: 0.5}];
	return {initiative, ...rollField(facts, "initiativeDice", initiative, ...parts)};
}

/** A check with a spellcasting ability, for a scroll: {bonus, dice?}. It uses no skill. */
export function castingCheck (facts, ability) {
	const {mod, inventory, modifier, d20Penalty} = facts;
	const half = jackWithoutSkill(facts);
	const ofItems = activeItemBonus(inventory, "bonusAbilityCheck") + fromTexts(facts, ability);
	const bonus = (mod[ability] || 0) + half + ofItems + modifier("check") + d20Penalty;
	return {bonus, ...rollField(facts, "dice", bonus, {bonus: half, times: 0.5})};
}
