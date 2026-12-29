// The skills of a character: the standard ones of 5e, and those that a homebrew file adds. A character knows a skill by
// its name in lower case. The skills of a homebrew file are on the sheet when the character comes from this file, or
// when something gives a proficiency in one of them.
import {ABILITIES, SKILLS} from "../util.js";
import {SKILL_VARIANTS} from "./curated.js";

const lc = s => String(s ?? "").toLowerCase();
/** Custom modifiers and effects name a skill in the same form (MOD_TARGETS_RE of shared/character.js). */
const NAME_RE = /^[a-z][a-z ]{2,19}$/;

/** The skills that the data adds: Map of the name to {ability, sources}. A name that two files use is one skill. */
export function addedSkills (list) {
	const out = new Map();
	for (const e of list || []) {
		const name = lc(e?.name).trim();
		if (!NAME_RE.test(name) || SKILLS[name] || !ABILITIES.includes(e.ability)) continue;
		if (!out.has(name)) out.set(name, {ability: e.ability, sources: new Set()});
		out.get(name).sources.add(lc(e.source));
	}
	return out;
}

/** The skill that a name in the data means: "Old Lore|TLotRR" is "old lore". null when neither 5e nor `added` has it. */
export function skillOf (name, added) {
	const key = lc(String(name).split("|")[0]).trim();
	return SKILLS[key] || added?.has(key) ? key : null;
}

/** The variants of the rules whose skills the data has. */
export function variantsIn (added) {
	const books = new Set([...added?.values() || []].flatMap(s => [...s.sources]));
	return Object.keys(SKILL_VARIANTS).filter(v => books.has(v) && Object.values(SKILL_VARIANTS[v].instead || {}).flat().every(name => added.has(name)));
}

/** The skills that a variant replaces -> the skills in their place. A skill without one has an empty list. */
function replacedSkills (rules) {
	const other = new Map(Object.entries(rules?.instead || {}));
	for (const sk of rules?.without || []) other.set(sk, []);
	return other;
}

/** The skills of the book of a variant that the character does not play -> the standard skills that they replace. */
function standardSkills (book, instead, added, other) {
	const out = new Map();
	for (const [sk, names] of Object.entries(instead)) {
		for (const name of names) {
			// Another book can have a skill with the same name. Then the name stays.
			const isOfBook = added.has(name) && [...added.get(name).sources].every(source => source === book);
			if (isOfBook) out.set(name, other.get(sk) || [sk]);
		}
	}
	return out;
}

/** The books whose own skills a character has: those of its classes, its species and its background. */
function skillBooks (char) {
	const keys = [...(char.levels || []).map(l => l?.class), char.species?.key, char.background?.key];
	return new Set(keys.map(key => lc(key).split("|")[1]).filter(book => book && !SKILL_VARIANTS[book]?.instead));
}

/**
 * The skills of a character. `variant` is the variant of the rules that the party plays, or null.
 * - `list`: the skills that every such character has.
 * - `abilityOf(skill)`
 * - `all(name)`: the skills that stand for a name of the data. More than one when the player must choose.
 * - `replaces(name)`: true when the variant does not have this skill.
 * - `find(name)`: the first of them, or null.
 * - `was(skill)`: the other names that count as this skill, for answers and modifiers from before a change of the variant.
 * - `ofClass(name)`: the skills that a class can choose at level 1, besides the ones in its data.
 * - `swaps`: the skills that a new character can take in the place of one of its class or background.
 * - `forTool(name)`: the skills that can take the place of a tool.
 *
 * Without the variant, the skills of its book count as the standard skills that they replace.
 */
export function skillsOf (char, added = new Map(), variant = null) {
	const rules = variantsIn(added).includes(variant) ? SKILL_VARIANTS[variant] : null;
	const other = replacedSkills(rules);
	for (const [book, {instead = {}}] of Object.entries(SKILL_VARIANTS)) {
		if (rules && book === variant) continue;
		for (const [name, skills] of standardSkills(book, instead, added, other)) other.set(name, skills);
	}
	const all = name => {
		const sk = skillOf(name, added);
		return sk ? other.get(sk) || [sk] : [];
	};
	const books = skillBooks(char);
	if (rules) books.add(variant);
	const own = [...added].filter(([name, s]) => !other.has(name) && [...s.sources].some(b => books.has(b))).map(([name]) => name);
	const standard = Object.keys(SKILLS).filter(sk => !other.has(sk));
	const names = [...other.keys()];
	return {
		list: own.length ? [...standard, ...own].sort() : standard,
		abilityOf: sk => (rules?.abilities && Object.hasOwn(rules.abilities, sk) ? rules.abilities[sk] : SKILLS[sk] || added.get(sk)?.ability),
		all,
		replaces: name => other.has(skillOf(name, added)),
		find: name => all(name)[0] || null,
		was: sk => names.filter(name => all(name)[0] === sk),
		ofClass: name => Object.entries(rules?.classes || {}).filter(([, classes]) => classes.includes(lc(name))).map(([sk]) => sk),
		swaps: rules?.swaps || [],
		forTool: name => rules?.forTools?.[name] || [],
	};
}
