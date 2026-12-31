// A rule for all data: a class has no spell of a level that its spell slots do not reach.
import {getSubclassFeature} from "../../shared/engine/data-index.js";
import {stripTags} from "../../shared/util.js";

/** The spells that a class gets from its data although it has no slots of their level: [{key, level: 3, slots: 2}]. */
function aboveSlots (result, idx) {
	return result.sheet.spellcasting.classes.flatMap(block => [...block.alwaysPrepared, ...block.bonusKnown]
		.map(key => ({key, level: idx.spells.get(key)?.level || 0, slots: block.maxLevel}))
		.filter(({level, slots}) => level > slots));
}

const nameOf = key => key.split("|")[0];
const describe = ({key, level, slots}) => `${nameOf(key)} (level ${level}, slots ${slots})`;

/** The spells above the slots as text: ["fireball (level 3, slots 2)"]. */
export const spellsAboveSlots = (result, idx) => aboveSlots(result, idx).map(describe);

const raw = value => JSON.stringify(value ?? "").toLowerCase();
const plain = value => stripTags(raw(value));

const refsOf = entry => (Array.isArray(entry) ? entry.flatMap(refsOf) : !entry || typeof entry !== "object" ? [] : [
	...(entry.type === "refSubclassFeature" ? [entry.subclassFeature] : []), ...Object.values(entry).flatMap(refsOf),
]);

/** The features of a subclass, also those that the text of another one shows. */
function featuresOf (subclass, idx) {
	const found = new Set();
	const add = ref => {
		const feature = getSubclassFeature(idx, ref.subclassFeature || ref);
		if (!feature || found.has(feature)) return;
		found.add(feature);
		refsOf(feature.entries).forEach(add);
	};
	(subclass.subclassFeatures || []).flat().forEach(add);
	return [...found];
}

/** The class level of a table row: the number in its first cell. Another first column, such as "Spell Level", names no class level. */
function levelOfRow (table, row, level) {
	const first = plain(table.colLabels?.[0]);
	return first.includes("level") && !first.includes("spell") ? parseInt(plain((row.row || row)[0]).replace(/^\D+/, ""), 10) || level : level;
}

/** The class levels at which a part of the text names a spell, also in a tag. `level` is the level of the feature. */
function levelsInText (entry, spell, level) {
	if (Array.isArray(entry)) return entry.flatMap(part => levelsInText(part, spell, level));
	if (Array.isArray(entry?.rows)) return entry.rows.filter(row => raw(row).includes(spell)).map(row => levelOfRow(entry, row, level));
	if (entry && typeof entry === "object") return Object.values(entry).flatMap(part => levelsInText(part, spell, level));
	return raw(entry).includes(spell) ? [level] : [];
}

/**
 * The spells above the slots that the author of homebrew did not write so. An author can go above the slots: the text of
 * the subclass gives the spell at this class level or before, or the spell has free uses, which need no slot.
 */
export function unintendedSpells (result, subclass, classLevel, idx) {
	const free = new Set(result.sheet.spellcasting.other.filter(spell => spell.uses).map(spell => spell.key));
	const inText = key => featuresOf(subclass, idx).some(({entries, level}) => levelsInText(entries, nameOf(key), level).some(from => from <= classLevel));
	return aboveSlots(result, idx).filter(({key}) => !free.has(key) && !inText(key)).map(describe);
}
