// 5etools has a field for each usual language. For any other language it says only "other", such as {common: true,
// other: true} or a choice from ["elvish", "other"]. The name stands only in the text, so this module reads it there.
// It keeps no list of names: books and homebrew add their own languages.
import {MAX_DEPTH} from "./feature-text.js";
import {lc, stripTags} from "../util.js";

/** The heading of the text about the languages: "Languages", "Languages:". */
const HEADING = /^languages?:?$/i;
/** A sentence that gives or offers languages. */
const GIVES = /\b(?:speaks?|reads?|writes?|knows?|learns?|choose (?:one|two|three|\d)|choice of)\b/i;
/** The words before the names: the last of them counts. */
const BEFORE_NAMES = /.*\b(?:write|speak|know|learn|choose \w+ of|choose either|choice of)\b:?/i;
/** A name starts with a capital letter, and so does each further word, except "of" and "the". */
const NAME = /^\p{Lu}[\p{L}'’-]*(?: (?:\p{Lu}[\p{L}'’-]*|of|the))*$/u;
const NO_NAME = /^(?:one|two|three|four|your|any|an?|it|you|if|or|choose|in)\b/i;
const NAME_LENGTH = 40;

/** The texts under a heading "Languages", as strings. */
function languageSection (entries, isInside = false, depth = 0) {
	if (typeof entries === "string") return isInside ? [entries] : [];
	if (Array.isArray(entries)) return entries.flatMap(one => languageSection(one, isInside, depth));
	if (!entries || typeof entries !== "object" || depth > MAX_DEPTH) return [];
	const inside = isInside || HEADING.test(String(entries.name ?? ""));
	return [entries.entry, entries.entries, entries.items].flatMap(one => languageSection(one, inside, depth + 1));
}

/** All strings of an entry, for one without a heading, such as a feat. */
function allTexts (entries, depth = 0) {
	if (typeof entries === "string") return [entries];
	if (Array.isArray(entries)) return entries.flatMap(one => allTexts(one, depth));
	if (!entries || typeof entries !== "object" || depth > MAX_DEPTH) return [];
	return [entries.entry, entries.entries, entries.items].flatMap(one => allTexts(one, depth + 1));
}

/** "your choice of Elvish or Reedish." gives "Elvish" and "Reedish". */
function namesIn (sentence) {
	const words = sentence.replace(/\([^)]*\)/g, "").replace(BEFORE_NAMES, "").replace(/[.;:]+\s*$/, "");
	return words.split(/\s*(?:,|\bor\b|\band\b)\s*/)
		.map(part => part.trim().replace(/^(?:either|the|also) /i, "").replace(/ languages?$/i, ""))
		.filter(part => part.length <= NAME_LENGTH && NAME.test(part) && !NO_NAME.test(part));
}

/** The languages that the fields of the entry name. */
function namedByFields (alternatives) {
	return new Set(alternatives.flatMap(grant => {
		const chosen = (grant?.choose?.from || []).map(name => lc(String(name).split("|")[0]));
		return [...Object.keys(grant || {}).map(lc), ...chosen];
	}));
}

/** The names that the text of an entry gives for the "other" languages of its fields. Empty when they are not readable. */
export function otherLanguages ({entries, languageProficiencies}) {
	const section = languageSection(entries);
	const texts = (section.length ? section : allTexts(entries)).map(text => stripTags(text));
	const sentences = texts.flatMap(text => text.split(/(?<=[.!?])\s+/));
	// A line of a list can be the names alone: "Languages: Reedish".
	const gives = sentences.filter(one => GIVES.test(one) || (section.length && namesIn(one).length === one.split(/,| or | and /).length));
	const named = namedByFields(languageProficiencies || []);
	const found = new Map(gives.flatMap(namesIn).map(name => [lc(name), name]));
	return [...found].filter(([key]) => !named.has(key)).map(([, name]) => name);
}
