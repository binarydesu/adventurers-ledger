// The tools and languages of a background that stand only in its list of proficiencies: "Languages: Two of your choice".
// 5etools has fields for them, but partner content and homebrew can leave them empty. This module writes each line as a
// sentence that text-proficiencies.js knows. Another line gives nothing.
import {MAX_DEPTH} from "./feature-text.js";
import {lc, stripTags} from "../util.js";

const COUNT = "one|two|three|four";

/** "Two of your choice", "Infernal and one other of your choice" */
function languageSentence (text) {
	const [, count] = new RegExp(`^(${COUNT})(?: languages?)? of your choice$`).exec(text) || [];
	return count ? `You learn ${count} languages of your choice.` : `You know ${text.replace(/ other of your choice$/, " other language of your choice")}.`;
}

/** "Choose one kind of gaming set", "One type of artisan's tools" */
function toolSentence (text) {
	const words = text.replace(/^choose /, "");
	const isOpen = new RegExp(`^(?:${COUNT}) (?:type|kind|set)s? of [a-z' ]+$`).test(words) && !words.endsWith("of your choice");
	return `You gain proficiency with ${words}${isOpen ? " of your choice" : ""}.`;
}

/** The line depends on something else, or it says that there is nothing. */
const NOT_CLEAR = /^(?:none|choose \w+ from|(?:as|depend)\w* )|\b(?:from|out of|dependent|as indicated)\b/;

/** [name of a line, the field of the data that counts first, how the line reads as a sentence]. */
const LINES = [
	[/^languages?$/, "languageProficiencies", languageSentence],
	[/^tools?(?: proficienc(?:y|ies))?$/, "toolProficiencies", toolSentence],
];

/** The items of all lists in a text. */
function itemsOf (entries, depth = 0) {
	if (!Array.isArray(entries) || depth > MAX_DEPTH) return [];
	return entries.flatMap(entry => (entry?.type === "list" && Array.isArray(entry.items) ? entry.items : itemsOf(entry?.entries, depth + 1)));
}

/** The lines of a background without a field in the data, as sentences. */
export function backgroundSentences (background) {
	return itemsOf(background.entries).flatMap(({name, entry, entries}) => {
		const label = lc(name).replace(/:$/, "");
		const text = [entry, ...(Array.isArray(entries) ? entries : [])].filter(one => typeof one === "string");
		const [, , toSentence] = LINES.find(([form, field]) => form.test(label) && !background[field]?.length) || [];
		if (!toSentence || text.length !== 1) return [];
		const words = lc(stripTags(text[0])).trim().replace(/\.$/, "");
		return NOT_CLEAR.test(words) ? [] : [toSentence(words)];
	});
}
