// The values that a class has only in its table: spell slots, the Pact Magic slots, and columns such as "Martial Arts".
// `level` is the class level.
import {stripTags} from "../util.js";

/** The label of a column in lower case. Homebrew also writes it with a no-break space. */
const labelOf = column => stripTags(column).replace(/\s+/g, " ").trim().toLowerCase();

/** The cell of a column at a level. `label` is in lower case. null when the class has no such column. */
function tableValue (cls, label, level) {
	for (const group of cls?.classTableGroups || []) {
		const column = (group.colLabels || []).findIndex(l => labelOf(l) === label);
		if (column >= 0) return group.rows?.[level - 1]?.[column] ?? null;
	}
	return null;
}

const groupsOf = caster => [...(caster.classTableGroups || []), ...(caster.subclassTableGroups || [])].filter(Boolean);

/** The number in a cell, such as 3 in 3 and "3rd". 0 for a dash and for an empty cell. */
const numberIn = cell => (typeof cell === "number" ? cell : parseInt(stripTags(String(cell ?? "")), 10) || 0);

/** The number in a column of the class at a level, or 0. `label` is in lower case. */
export const columnNumber = (cls, label, level) => numberIn(tableValue(cls, label, level));

/** The label of a column that links to a list of options: "{@filter Maneuvers Known|optionalfeatures|source=…|feature type=MV:BB}". */
const OPTIONS_LINK = /^\{@filter ([^|}]+)\|optionalfeatures\|(?:[^}]*\|)?feature type=([^|}]+)[^}]*\}(?: known)?$/i;
/** Such columns count something else than the options that the character has. */
const NO_PICKS = /\b(?:level|slots?|draws?|inscribed|held|bound|max(?:imum)?)\b|^\d/i;
const LEVELS = 20;

/**
 * The lists of options that only the table of a class or a subclass has, in the form of `optionalfeatureProgression`. Partner content and
 * homebrew often leave this field out. Options never become fewer, so a column with a lower number later is no such list.
 */
export function optionColumns (caster) {
	return groupsOf(caster).flatMap(({colLabels, rows}) => (colLabels || []).flatMap((label, column) => {
		const [, name, types] = (typeof label === "string" && OPTIONS_LINK.exec(label.trim())) || [];
		if (!name || NO_PICKS.test(name) || rows?.length !== LEVELS) return [];
		const progression = rows.map(row => numberIn(row?.[column]));
		const isRising = progression.every((n, i) => !i || n >= progression[i - 1]);
		return isRising && progression.at(-1) ? [{name: name.trim(), featureType: types.split(";").map(type => type.trim()), progression}] : [];
	}));
}

/** The slots in a cell. "2+1" is 3: homebrew writes slots with an extra use apart, and they also cast every other spell. */
const slotsIn = cell => String(cell ?? "").split("+").reduce((sum, part) => sum + numberIn(part), 0);

/** The labels of the columns with a cell. A label that is there twice by mistake makes the rows shorter than the labels. */
function labelsOfCells ({colLabels, rows}) {
	const labels = (colLabels || []).map(labelOf);
	return rows?.[0]?.length < labels.length ? [...new Set(labels)] : labels;
}

/**
 * The slots in a table with plain columns "1st", "2nd", "3rd", …, as homebrew writes them, also between other columns.
 * null when a column is missing between them.
 */
function plainSlots (groups, level) {
	for (const group of groups) {
		const labels = labelsOfCells(group);
		const columns = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th"].map(label => labels.indexOf(label));
		const count = columns.findLastIndex(column => column >= 0) + 1;
		if (count < 2 || columns.slice(0, count).includes(-1)) continue;
		return columns.slice(0, count).map(column => slotsIn(group.rows?.[level - 1]?.[column]));
	}
	return null;
}

/** The spell slots of a class or subclass by spell level. null without a table of slots. */
export function slotRowAt (caster, level) {
	const groups = groupsOf(caster);
	const table = groups.find(group => Array.isArray(group.rowsSpellProgression));
	return table ? (table.rowsSpellProgression[level - 1] || []).map(n => Number(n) || 0) : plainSlots(groups, level);
}

/** The names of the column with the level of the Pact Magic slots. */
const PACT_LEVEL = ["slot level", "spell slot level", "spell level"];

/** The Pact Magic slots of a class or subclass: {count, level}. All of them have the same level. null without such a table. */
export function pactSlotsAt (caster, level) {
	for (const {colLabels, rows} of groupsOf(caster)) {
		const labels = (colLabels || []).map(labelOf);
		const [countColumn, levelColumn] = [labels.indexOf("spell slots"), labels.findIndex(label => PACT_LEVEL.includes(label))];
		if (countColumn < 0 || levelColumn < 0) continue;
		const row = rows?.[level - 1];
		return row ? {count: numberIn(row[countColumn]), level: numberIn(row[levelColumn])} : null;
	}
	return null;
}

/** A class that pays for its spells with points has no slots, and a column has the highest level of its spells. */
const HIGHEST_LEVEL = /^(?:(?:max|maximum|highest) )?(?:spell|slot) level$|^(?:spell|mental) limit$/;

/** The highest level of a spell in such a column. null without one. */
function highestSpellAt (caster, level) {
	for (const {colLabels, rows} of groupsOf(caster)) {
		const column = (colLabels || []).findIndex(label => HIGHEST_LEVEL.test(labelOf(label)));
		if (column >= 0) return numberIn(rows?.[level - 1]?.[column]);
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

/** Whether the slots of a caster are Pact Magic. Homebrew also names a class "pact" that has a table of usual slots. */
export const isPactCaster = (caster, level) => caster.casterProgression === "pact" && (Boolean(pactSlotsAt(caster, level)) || !slotRowAt(caster, level));

/** The highest level of the spells that a class can cast at its level. 0: no slots yet. null: no spellcasting, or no table that says it. */
export function slotLevelOf ({cls, subclass, level}) {
	const caster = casterOf({cls, subclass});
	if (!caster) return null;
	const pact = isPactCaster(caster, level) ? pactSlotsAt(caster, level) : null;
	if (pact) return pact.level;
	const slots = slotRowAt(caster, level);
	return slots ? slots.findLastIndex(n => n > 0) + 1 : highestSpellAt(caster, level);
}
