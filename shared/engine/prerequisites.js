// Whether a character meets the prerequisites of a feat or an optional feature. `shared/prerequisite.js` has their text.

const lc = s => String(s ?? "").toLowerCase();
const EPIC_BOON_LEVEL = 19;

/** Whether a class feature is the "Epic Boon" of the 2024 rules: an epic boon or another feat. */
export const isEpicBoon = name => lc(name) === "epic boon";

/** The level that a prerequisite asks for. The data has a number, or an object with the class. */
const levelOf = prerequisite => (typeof prerequisite.level === "number" ? prerequisite.level : prerequisite.level?.level);

/**
 * The lowest character level at which a feat can be taken: the lowest level among its alternative
 * prerequisites. An Epic Boon without a level in the data needs level 19.
 */
export function featLevel (feat) {
	const alternatives = Array.isArray(feat.prerequisite) && feat.prerequisite.length ? feat.prerequisite : [{}];
	return Math.min(...alternatives.map(p => levelOf(p) || (feat.category === "EB" ? EPIC_BOON_LEVEL : 1)));
}

/**
 * Whether a species is of the kind that a prerequisite names. "Elf (High)" and "Sea Elf" are elves, a "Half-Elf" is not.
 * `countsAs` has the kinds that stand only in the data. "small race" means the size.
 */
function speciesIs (species, wanted) {
	const name = lc(wanted).trim();
	if (!name) return true;
	if (name === "small race") return species.size === "S";
	const words = text => ` ${lc(text).split(/[^\p{L}\p{N}'’-]+/u).join(" ")} `;
	return [species.name, ...species.countsAs].some(n => words(n).includes(words(name)));
}

const allAtLeast = (wanted, scores) => Object.entries(wanted).every(([ability, score]) => (scores?.[ability] ?? 0) >= score);

/** 2014 "the ability to cast at least one spell" is also met by species or feat spells. */
function castsSpells (sheet, {spellcasting}) {
	if (sheet.spellcasting?.classes?.length) return true;
	return Boolean(spellcasting) && sheet.ruleset === "2014" && sheet.spellcasting?.other?.length > 0;
}

/** Armor and weapon categories. Another kind of proficiency passes. */
function hasProficiencies (sheet, wanted) {
	return Object.entries(wanted).every(([kind, value]) => {
		if (kind === "armor") return sheet.proficiencies?.armor?.includes(String(value).toLowerCase());
		if (kind === "weapon") return sheet.proficiencies?.weapons?.includes(String(value).toLowerCase());
		return true;
	});
}

/**
 * Check 5etools feat/optional-feature prerequisites against a computed sheet. Unknown prerequisite types pass.
 * `scores` are the ability scores that count: those before the feat, or those of the sheet.
 */
export function prereqMetBySheet (prereqs, sheet, level, scores = sheet.scores) {
	if (!Array.isArray(prereqs) || !prereqs.length) return true;
	return prereqs.some(p => {
		if (p.level && (level ?? sheet.totalLevel) < levelOf(p)) return false;
		if (p.ability && !p.ability.some(wanted => allAtLeast(wanted, scores))) return false;
		if ((p.spellcasting || p.spellcasting2020 || p.spellcastingFeature) && !castsSpells(sheet, p)) return false;
		if (p.proficiency && !p.proficiency.some(wanted => hasProficiencies(sheet, wanted))) return false;
		if (p.race && sheet.species && !p.race.some(race => speciesIs(sheet.species, race.name))) return false;
		return true;
	});
}
