// The prerequisites of feats and optional features as text, and the names of the feat categories. The lists, the
// details and the decisions of the builder all take them from here.
import {displayName, stripTags} from "./util.js";

const CATEGORIES = new Map([
	["G", "General"], ["O", "Origin"], ["FS", "Fighting Style"], ["FS:P", "Fighting Style"], ["FS:R", "Fighting Style"],
	["EB", "Epic Boon"], ["D", "Dragonmark"], ["DG", "Dark Gift"],
]);
/** "O" gives "Origin". Homebrew has categories of its own, and their code is a name already. */
export const featCategoryName = code => CATEGORIES.get(code) || (code ? String(code) : "");

const ABILITY = new Map([["str", "Str"], ["dex", "Dex"], ["con", "Con"], ["int", "Int"], ["wis", "Wis"], ["cha", "Cha"]]);
const ALIGNMENT = new Map([
	["L", "lawful"], ["N", "neutral"], ["NX", "neutral"], ["C", "chaotic"], ["G", "good"], ["NY", "neutral"], ["E", "evil"],
	["U", "unaligned"], ["A", "any"],
]);
const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
const listOf = v => (Array.isArray(v) ? v : [v]);
const or = (v, text) => listOf(v).map(text).filter(Boolean).join(" or ");
/** "thirsting blade|xphb" gives "Thirsting Blade", and "initiate|src|Initiate (Moon)" has its own text. */
const nameOf = uid => {
	const [name, , shown] = stripTags(String(uid)).split("|");
	return displayName((shown || name).split("#")[0]);
};
/** "Tome" gives "Pact of the Tome". Homebrew also has the full name, such as "Pact of the Wand" or "Pact of Alchemy". */
export const pactName = pact => (/^pact\b/i.test(pact) ? String(pact) : `Pact of the ${pact}`);
/** A category alone, or with a number: {category: "O", count: 2}. */
const categoryOf = x => (typeof x === "object" && x ? `${x.count} ${featCategoryName(x.category)}` : featCategoryName(x));
/** The text of a species, a background or a feat: a name, or an object with a text or a name. */
function named (x) {
	if (typeof x !== "object" || !x) return nameOf(x);
	return stripTags(x.displayEntry || x.entrySummary || x.entry || nameOf([x.name, x.subrace].filter(Boolean).join(" ")));
}
/** One entry of {armor: "medium"} or {weaponGroup: ["simple", "martial"]}: "Medium or ... proficiency". */
function proficiencyText ([kind, value]) {
	const names = listOf(value).filter(name => typeof name === "string").map(name => nameOf(name).toLowerCase());
	return `${names.join(" or ")} ${kind === "weaponGroup" ? "weapon" : kind} proficiency`.trim();
}
const isSpellcaster = () => "Spellcasting";
const isPlain = v => stripTags(String(v));

/** The kinds of the 5etools data, in the order of the text. A kind that is not here has no text. */
const KINDS = {
	__proto__: null,
	level: v => (typeof v === "object" ? `${v.class?.name || ""} level ${v.level}`.trim() : `Level ${v}`),
	pact: pactName,
	patron: v => `${v} patron`,
	spell: v => or(v, named),
	feat: v => or(v, nameOf),
	optionalfeature: v => or(v, nameOf),
	feature: v => or(v, isPlain),
	featCategory: v => `${or(v, categoryOf)} feat`,
	exclusiveFeatCategory: v => `No other ${or(v, categoryOf)} feat`,
	race: v => or(v, named),
	species: v => or(v, named),
	background: v => or(v, named),
	ability: v => or(v, a => Object.entries(a).map(([k, n]) => `${ABILITY.get(k) || k} ${n}`).join(" and ")),
	proficiency: v => or(v, p => Object.entries(p).map(proficiencyText).join(" and ")),
	spellcasting: isSpellcaster,
	spellcasting2020: isSpellcaster,
	spellcastingFeature: isSpellcaster,
	spellcastingPrepared: isSpellcaster,
	spellcastingFocus: () => "Spellcasting focus",
	psionics: () => "Psionics",
	alignment: v => `Alignment: ${[...new Set(listOf(v).map(x => ALIGNMENT.get(x) || String(x)))].join(", ")}`,
	group: v => `${or(v, x => capital(String(x)))} group`,
	campaign: v => `${or(v, isPlain)} campaign`,
	culture: v => `${or(v, isPlain)} culture`,
	membership: v => `Membership in the ${or(v, isPlain)}`,
	item: v => listOf(v).map(isPlain).join(" and "),
	other: isPlain,
	otherSummary: v => (v?.entry ? stripTags(v.entry) : ""),
};

/** The text of the field `prerequisite`: one of its entries is enough, and everything in an entry must be true. */
export function prerequisiteText (list) {
	return (Array.isArray(list) ? list : []).map(p => {
		const parts = Object.keys(KINDS).filter(kind => p?.[kind] != null && p[kind] !== false).map(kind => KINDS[kind](p[kind]));
		return [...new Set(parts.filter(Boolean))].join(", ");
	}).filter(Boolean).join(" or ");
}

/** The kinds that have a text. A test compares them with the data. */
export const PREREQUISITE_KINDS = Object.keys(KINDS);
