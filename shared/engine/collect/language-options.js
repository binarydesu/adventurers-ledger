// The languages that a character can choose. `rules` is what `rulesOf` gives.
import {displayName, lc} from "../../util.js";
import {bookVersion, fitsRuleset, isNewerBook} from "../rules-version.js";
import {ruleFor} from "../rule-differences.js";

/** The languages that only a feature of a class teaches. */
const SECRET = ["druidic", "thieves' cant"];

const isSpecial = language => ["exotic", "rare"].includes(language.type);
const groupOfSource = ({idx}, language) => idx.sourceById?.get(lc(language.source))?.group;

/**
 * The languages of the allowed books. The 2014 rules do not have the new languages of the 2024 books, such as a sign
 * language, and these entries do not say so themselves. Without an older book, the new ones are better than none.
 */
function allowedLanguages ({idx, ruleset, allowsSource}) {
	const all = [...idx.languages.values()].filter(language => fitsRuleset(language, ruleset) && allowsSource(language.source));
	const isNewer = language => isNewerBook(bookVersion(idx, language.source), ruleset);
	const hasOlder = all.some(language => groupOfSource({idx}, language) === "core" && !isNewer(language));
	return {all, isNewer: language => hasOlder && isNewer(language)};
}

/** The sources that a character belongs to: its class, species and background, and the skill list of the party. */
function ownSources ({char, variants, levels}) {
	const keys = [char.species?.key, char.background?.key, ...levels.map(l => l?.class)];
	const sources = keys.map(key => String(key ?? "").split("|")[1]);
	return new Set([...sources, variants.skills].map(lc).filter(Boolean));
}

/**
 * The languages that count: `byName` has one entry for each name, and `near` the names from a book that the character
 * has to do with.
 */
function knownLanguages (rules) {
	// Setting books (Forgotten Realms, Dragonlance, ...) add dozens of languages. Without an allow list,
	// only the core books and homebrew count. A party that allows a book on purpose gets its languages.
	const isOpen = group => rules.onlyListedSources || ["core", "homebrew"].includes(group);
	const chosen = new Set(Object.values(rules.char.choices || {}).flat());
	const own = ownSources(rules);
	// Several books define the same language with different types (Sylvan is standard in GGR, rare in
	// XPHB). The core book of the ruleset decides; otherwise the first definition counts.
	const isCore = language => lc(language.source) === lc(rules.coreSource);
	const near = new Set();
	const byName = new Map();
	const {all, isNewer} = allowedLanguages(rules);
	for (const language of all) {
		const group = groupOfSource(rules, language);
		const name = lc(language.name);
		const isChosen = chosen.has(name) || chosen.has(`language:${name}`);
		if (!isOpen(group) || (isNewer(language) && !isChosen)) continue;
		// A core language without a type is the tongue of one kind of monster (Blink Dog, Otyugh). The language
		// tables of the rules do not have it. A character that chose one before keeps it.
		if (!language.type && group === "core" && !isChosen) continue;
		if (rules.onlyListedSources || group === "core" || own.has(lc(language.source))) near.add(name);
		const before = byName.get(name);
		if (!before || (isCore(language) && !isCore(before))) byName.set(name, language);
	}
	return {byName, near};
}

/** The part of the page where a language stands. */
function groupOf (rules, language) {
	if (groupOfSource(rules, language) === "homebrew") return "homebrew";
	if (language.type === "standard") return "standard";
	if (!isSpecial(language)) return "other";
	return ruleFor(rules.ruleset, "uncommonLanguages");
}

/** Whether the rules give a language of a group only with the permission of the DM. */
function needsPermission (group, kind) {
	if (group === "exotic") return kind !== "exotic";
	return group === "rare" && kind === "standard";
}

/**
 * The options of a free choice. `kind` is "standard", "exotic" or nothing for any language. `group` is the part of the
 * page where a language stands: the tables of the rules ("standard", and "exotic" in 2014 or "rare" in 2024), "other"
 * without a table, and "homebrew". `ask` marks the ones that the rules give only with the permission of the DM. A random
 * choice leaves out the ones with `more`: those with `ask`, and those of a homebrew world that the character has nothing
 * from.
 */
export function languageOptions (rules, kind = null) {
	const {byName, near} = knownLanguages(rules);
	const options = [];
	for (const [name, language] of byName) {
		if (language.type === "secret" || SECRET.includes(name)) continue;
		const group = groupOf(rules, language);
		if (kind === "standard" && group === "other") continue;
		if (kind === "exotic" && !isSpecial(language)) continue;
		const ask = needsPermission(group, kind);
		const more = ask || !near.has(name) || (kind === "standard" && language.type !== "standard");
		const marks = {...(ask ? {ask} : {}), ...(more ? {more} : {})};
		options.push({value: name, label: language.name || displayName(name), group, ...marks, source: language.source});
	}
	return options.sort((a, b) => (a.value < b.value ? -1 : 1));
}
