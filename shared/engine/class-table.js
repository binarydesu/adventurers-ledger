// The values that a class has only in its table: spell slots, the Pact Magic slots, and columns such as "Martial Arts".
// `level` is the class level.
import {stripTags} from "../util.js";

const labelOf = column => stripTags(column).toLowerCase();

/** The cell of a column at a level. `label` is in lower case. null when the class has no such column. */
export function tableValue (cls, label, level) {
	for (const group of cls?.classTableGroups || []) {
		const column = (group.colLabels || []).findIndex(l => labelOf(l) === label);
		if (column >= 0) return group.rows?.[level - 1]?.[column] ?? null;
	}
	return null;
}

/** The spell slots of a class or subclass by spell level. null without a table of slots. */
export function slotRowAt (caster, level) {
	const groups = [...(caster.classTableGroups || []), ...(caster.subclassTableGroups || [])];
	const table = groups.find(group => Array.isArray(group.rowsSpellProgression));
	return table ? (table.rowsSpellProgression[level - 1] || []).map(n => Number(n) || 0) : null;
}

/** The Pact Magic slots of a class: {count, level}. All of them have the same level. null without such a table. */
export function pactSlotsAt (cls, level) {
	for (const group of cls.classTableGroups || []) {
		const labels = (group.colLabels || []).map(labelOf);
		const [countColumn, levelColumn] = [labels.indexOf("spell slots"), labels.indexOf("slot level")];
		if (countColumn < 0 || levelColumn < 0) continue;
		const row = group.rows?.[level - 1];
		if (!row) return null;
		const slotLevel = row[levelColumn];
		return {
			count: Number(row[countColumn]) || 0,
			level: typeof slotLevel === "number" ? slotLevel : parseInt(stripTags(String(slotLevel)), 10) || 0,
		};
	}
	return null;
}

/** The bonus to the speed without armor, such as that of the Monk. 0 for another class. */
export function unarmoredMovement (cls, level) {
	const cell = tableValue(cls, "unarmored movement", level);
	return cell?.type === "bonusSpeed" ? Number(cell.value) || 0 : 0;
}

/** The die of Martial Arts, such as "1d6". null for another class. */
export function martialArtsDie (cls, level) {
	const cell = tableValue(cls, "martial arts", level);
	const die = cell?.type === "dice" ? cell.toRoll?.[0] : null;
	return die ? `${die.number || 1}d${die.faces}` : null;
}

/** The entry that has the spellcasting: the class, or its subclass, or null for a class without spells. */
export function casterOf ({cls, subclass}) {
	if (cls?.casterProgression) return cls;
	return subclass?.casterProgression ? subclass : null;
}

/** The highest level of the spell slots that a class has at its level. 0: no slots yet. null: no spellcasting, or no table of slots. */
export function slotLevelOf ({cls, subclass, level}) {
	const caster = casterOf({cls, subclass});
	if (!caster) return null;
	if (caster.casterProgression === "pact") return pactSlotsAt(cls, level)?.level ?? null;
	const slots = slotRowAt(caster, level);
	return slots ? slots.findLastIndex(n => n > 0) + 1 : null;
}
