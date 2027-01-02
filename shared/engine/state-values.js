// What a state changes, in a form that the sheet can show: "armor class +3". The rules of a state can depend on the
// character, so this module puts its numbers in.
import {DEFENSE_KINDS} from "./own-defenses.js";
import {lc} from "../util.js";

const LISTS = [...DEFENSE_KINDS, "skills", "expertise", "saves"];

/** The number of a bonus for a character. `given` is from sheet/given.js. */
const numberOf = (bonus, given) => (typeof bonus === "function" ? bonus(given) : bonus);
/** The notes for rolls with the numbers of their bonuses. The player adds no bonus of 0 or less. */
export const notesWithNumbers = (notes, given) => notes.map(note => (note.value ? {...note, value: numberOf(note.value, given)} : note))
	.filter(({kind, value}) => kind !== "bonus" || value > 0);

/** What changes for some attacks. `of` is "melee" or "ranged" when the boost is for all attacks of this kind. */
const rowOfBoost = ({attack, damage, ability, dice, type, on, words}, given) => ({
	kind: "attackBoost",
	attack: attack?.(given) || 0,
	damage: damage?.(given) || 0,
	words: words || null,
	...(ability ? {ability} : {}),
	...(dice ? {dice, type} : {}),
	...(on.kind && !words ? {of: on.kind} : {}),
});

/** One rule in the form of FLAT_EFFECTS as rows: [{kind, value, of?}]. */
function rowsOfRule (rule, given) {
	const rows = [];
	const add = (kind, bonus, of = null) => {
		const value = numberOf(bonus, given);
		if (value) rows.push({kind, value, ...(of ? {of} : {})});
	};
	add("ac", rule.acBonus ? rule.acBonus(given) + (rule.ac || 0) : rule.ac);
	add("acAtLeast", rule.acAtLeast);
	add("speedTimes", rule.speedTimes);
	add("speed", rule.speed || rule.speeds);
	add("speedAtMost", rule.speedAtMost);
	add("onlySpeed", Boolean(rule.onlySpeed));
	add("save", rule.saveBonus, rule.saves);
	add("check", rule.checkBonus, rule.checks);
	for (const skill of rule.skills || []) add(`skill.${skill}`, rule.skillBonus);
	add("initiative", rule.initiative);
	add("reach", rule.reach);
	add("spellAttack", rule.spellAttack);
	add("spellDc", rule.spellDc);
	add("criticalFrom", rule.criticalFrom);
	add("criticalLess", rule.criticalLess);
	add("strengthDamage", rule.strengthDamage);
	add("damage", rule.strikeDamage);
	add("cover", rule.cover);
	add("jumpTimes", rule.jump?.times);
	if (rule.jump && !rule.jump.times) add("jump", true);
	add("fall", Boolean(rule.fall));
	add("carry", Boolean(rule.carrySizes || rule.carryTimes));
	const {attackBoost: boost} = rule;
	if (boost) rows.push(rowOfBoost(boost, given));
	return rows;
}

/**
 * The values of a state as rows: {kind, value} for a bonus, {kind, names} for a list such as "resist", and {kind, feet} for
 * a speed or a sense. `feet` null is a speed equal to the walking speed.
 * A note for a roll is {kind: "note", roll, targets, condition}. `values` is a list of values from text-states.js.
 */
export function stateRows (values, given) {
	const rows = LISTS.flatMap(kind => {
		const names = [...new Set(values.flatMap(more => more[kind] || []).map(lc))];
		return names.length ? [{kind, names}] : [];
	});
	for (const {senses = [], speeds = [], rules = [], notes = [], armorClass} of values) {
		if (armorClass) rows.push({kind: "armorClass", value: armorClass.base + armorClass.abilities.reduce((all, ab) => all + (given.mod?.[ab] || 0), 0)});
		rows.push(...senses.map(({sense, feet}) => ({kind: "sense", names: [sense], feet})));
		rows.push(...speeds.map(({mode, feet, times}) => ({kind: mode, feet, ...(times ? {times} : {})})));
		rows.push(...notesWithNumbers(notes, given).map(note => ({...note, kind: "note", roll: note.kind})));
		rows.push(...rules.flatMap(rule => rowsOfRule(rule, given)));
	}
	return rows;
}
