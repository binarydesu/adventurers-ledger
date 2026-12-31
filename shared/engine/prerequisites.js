// Whether a character meets the prerequisites of a feat or an optional feature. `shared/prerequisite.js` has their text.

import {lc} from "../util.js";
import {hasWords} from "./held.js";
import {ruleFor} from "./rule-differences.js";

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
	return [species.name, ...species.countsAs].some(own => hasWords(own, name));
}

const allAtLeast = (wanted, scores) => Object.entries(wanted).every(([ability, score]) => (scores?.[ability] ?? 0) >= score);

/** 2014 "the ability to cast at least one spell" is also met by species or feat spells. */
function castsSpells (sheet, {spellcasting}) {
	if (sheet.spellcasting?.classes?.length) return true;
	return Boolean(spellcasting) && ruleFor(sheet.ruleset, "anySpellMakesCaster") && sheet.spellcasting?.other?.length > 0;
}

const listOf = value => (Array.isArray(value) ? value : [value]);

/** Armor and weapon categories. One name of a list is enough. Another kind of proficiency passes. */
function hasProficiencies (sheet, wanted) {
	const {armor, weapons} = sheet.proficiencies || {};
	const own = {__proto__: null, armor, weapon: weapons, weaponGroup: weapons};
	return Object.entries(wanted).every(([kind, value]) => !(kind in own) || listOf(value).some(name => own[kind]?.includes(lc(name))));
}

/** A category alone, or with a number: {category: "O", count: 2}. */
const hasCategory = (held, wanted) => held.countOfCategory(wanted?.category ?? wanted) >= (wanted?.count ?? 1);

/**
 * The prerequisites that ask for something that the character has or not. One entry of a list is enough, except for
 * the categories that must not be there.
 */
const MISSING = {
	__proto__: null,
	feat: (held, uid) => held.lacksFeat(uid),
	optionalfeature: (held, uid) => held.lacksOption(uid),
	pact: (held, name) => held.lacksPact(name),
	spell: (held, wanted) => held.lacksSpell(wanted),
	feature: (held, name) => held.lacksFeature(name),
	background: (held, background) => Boolean(background?.name ?? background) && held.lacksBackground(background.name ?? background),
	level: (held, level) => typeof level === "object" && held.lacksClassLevel(level),
	featCategory: (held, wanted) => !hasCategory(held, wanted),
};

function hasAll (held, prerequisite) {
	if (listOf(prerequisite.exclusiveFeatCategory ?? []).some(category => hasCategory(held, category))) return false;
	return Object.keys(MISSING).every(kind => prerequisite[kind] == null || !listOf(prerequisite[kind]).every(wanted => MISSING[kind](held, wanted)));
}

/**
 * Check 5etools feat/optional-feature prerequisites against a computed sheet. Unknown prerequisite types pass.
 * `scores` are the ability scores that count: those before the feat, or those of the sheet. `held` is what the character
 * has at this point. Without it, only the values of the sheet count.
 * @param {object[]|undefined} prereqs
 * @param {object} sheet
 * @param {{level?: number, scores?: object, held?: import("./held.js").Held}} [at]
 */
export function prereqMetBySheet (prereqs, sheet, {level = sheet.totalLevel, scores = sheet.scores, held = null} = {}) {
	if (!Array.isArray(prereqs) || !prereqs.length) return true;
	return prereqs.some(p => {
		if (p.level && level < levelOf(p)) return false;
		if (p.ability && !p.ability.some(wanted => allAtLeast(wanted, scores))) return false;
		if ((p.spellcasting || p.spellcasting2020 || p.spellcastingFeature) && !castsSpells(sheet, p)) return false;
		if (p.proficiency && !p.proficiency.some(wanted => hasProficiencies(sheet, wanted))) return false;
		if (p.race && sheet.species && !p.race.some(race => speciesIs(sheet.species, race.name))) return false;
		return !held || hasAll(held, p);
	});
}
