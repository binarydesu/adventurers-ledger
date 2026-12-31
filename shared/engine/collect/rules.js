// What stays the same while the engine collects: the character document, the rules data, and what of it the rules year,
// the sources and the variants of the party allow.
import {ABILITIES, parseUid, profBonus, lc} from "../../util.js";
import {getEntity} from "../data-index.js";
import {moreAbilities, RAISED_BY_LEVELS} from "../more-abilities.js";
import {skillsOf} from "../skills.js";
import {backgroundFits, fitsRuleset, has2024Print, makeSourceFilter, spellFitsRuleset} from "../sources.js";

/** Whether an entry belongs to the rules year: its own `edition` says it, else the rule for its kind. */
function fitsYear (idx, ruleset, ent, kind) {
	if (!ent) return false;
	const is2024 = ruleset === "2024";
	if (ent.edition === "one") return is2024;
	if (ent.edition === "classic") return !is2024;
	const ofSource = idx.sourceById.get(lc(ent.source))?.edition;
	switch (kind) {
		case "feat": return is2024 ? Boolean(ent.category) || ofSource === "2024" : ofSource !== "2024";
		case "background": return backgroundFits(idx, ent, ruleset);
		case "optionalfeature": return is2024 ? !has2024Print(idx, ent, kind) : ofSource !== "2024";
		default: return fitsRuleset(ent, ruleset, uid => getEntity(idx, kind, parseUid(uid).key));
	}
}

/**
 * The rules. Nothing changes them during an evaluation.
 * @typedef {object} Rules
 * @property {object} char the character document
 * @property {object} idx the index of the rules data
 * @property {"2014"|"2024"} ruleset
 * @property {object|null} form the stat block of the Wild Shape form whose values the sheet shows
 * @property {string} coreSource the source of the core book of the rules year
 * @property {object} variants the variants of the rules that the party plays, see shared/variants.js
 * @property {object[]} levels the class levels of the document
 * @property {number} totalLevel
 * @property {number} level the total level, but at least 1. A character without a class counts as level 1.
 * @property {number} pb the proficiency bonus
 * @property {object} skills what `skillsOf` gives
 * @property {string[]} moreAbilities Honor and Sanity, with their variant
 * @property {string[]} abilities the six abilities and `moreAbilities`
 * @property {string[]} freeAbilities where "an ability of your choice" can go
 * @property {boolean} onlyListedSources whether the policy names each source that counts
 * @property {function(string): boolean} allowsSource
 * @property {function(object, string): boolean} fits whether an entry of a kind belongs to the rules year
 * @property {function(object): boolean} allowsSpell whether the source and the rules year of a spell count
 */

/** @returns {Rules} */
export function rulesOf (char, idx, {sourcePolicy, form = null} = {}) {
	const ruleset = char.ruleset === "2014" ? "2014" : "2024";
	const policy = sourcePolicy || char.sourcePolicy;
	const variants = sourcePolicy?.variants || {};
	const more = moreAbilities(variants);
	const abilities = [...ABILITIES, ...more];
	const levels = Array.isArray(char.levels) ? char.levels : [];
	const level = Math.max(1, levels.length);
	const allowsSource = makeSourceFilter(policy);
	return {
		char,
		idx,
		ruleset,
		form,
		coreSource: ruleset === "2024" ? "XPHB" : "PHB",
		variants,
		levels,
		totalLevel: levels.length,
		level,
		pb: profBonus(level),
		skills: skillsOf(char, idx?.skills, variants.skills),
		moreAbilities: more,
		abilities,
		freeAbilities: abilities.filter(ab => ABILITIES.includes(ab) || RAISED_BY_LEVELS.includes(ab)),
		onlyListedSources: policy?.mode === "whitelist",
		allowsSource,
		fits: (ent, kind) => fitsYear(idx, ruleset, ent, kind),
		allowsSpell: spell => allowsSource(spell.source) && spellFitsRuleset(idx, spell, ruleset),
	};
}

/** Whether a feature is of the species, which the form of the 2024 rules takes away. */
export const isLostInForm = ({form, ruleset}, feature) => Boolean(form) && ruleset === "2024" && feature.origin?.type === "species";
