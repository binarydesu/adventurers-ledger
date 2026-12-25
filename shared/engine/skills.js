// The skills of a character: the standard ones of 5e, and those that a homebrew file adds. A character knows a skill by
// its name in lower case. The skills of a homebrew file are on the sheet when the character comes from this file, or
// when something gives a proficiency in one of them.
import {ABILITIES, SKILLS} from "../util.js";
import {SKILL_SETTINGS} from "./curated.js";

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

/** The book that sets the skills of a character: the one of the first class, or of the species and the background before that. */
function settingOf (char, added) {
	const source = key => lc(key).split("|")[1] || "";
	const cls = char.levels?.[0]?.class;
	const from = cls ? [cls] : [char.species?.key, char.background?.key];
	const setting = from.map(key => SKILL_SETTINGS[source(key)]).find(Boolean);
	// Without the skills of the book, the standard ones stay.
	return setting && Object.values(setting.instead).every(name => added.has(name)) ? setting : null;
}

/** {list, abilityOf(skill), find(name)} for a character. `list` has the skills that every such character has. */
export function skillsOf (char, added = new Map()) {
	const sources = new Set([...(char.levels || []).map(l => l?.class), char.species?.key, char.background?.key].map(key => lc(key).split("|")[1]).filter(Boolean));
	const setting = settingOf(char, added);
	const standard = Object.keys(SKILLS).filter(sk => !setting || !(setting.without.includes(sk) || Object.hasOwn(setting.instead, sk)));
	const own = [...added].filter(([, s]) => [...s.sources].some(x => sources.has(x))).map(([name]) => name);
	return {
		list: own.length ? [...standard, ...own].sort() : standard,
		abilityOf: sk => (setting && Object.hasOwn(setting.abilities, sk) ? setting.abilities[sk] : SKILLS[sk] || added.get(sk)?.ability),
		find (name) {
			const sk = skillOf(name, added);
			return sk && setting && Object.hasOwn(setting.instead, sk) ? setting.instead[sk] : sk;
		},
	};
}
