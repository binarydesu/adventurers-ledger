// The natural weapons that the player picks for good from the text of a trait or a feat: "Choose one of the following
// options", and one of them is a pair of claws. Such texts have many forms, so only a trait with a weapon among its
// options asks. `traitOptions` in species.js reads the lists that name their level.
import {betterStrikes} from "./better-strikes.js";
import {naturalWeapons} from "./natural-weapons.js";
import {nounIn} from "./natural-weapon-forms.js";
import {READING, sentences, sentencesOf} from "./feature-text.js";
import {ASKS} from "./pick-words.js";
import {numberOf} from "./number-words.js";

const MAX_DEPTH = 3;
const MAX_OPTIONS = 40;
/** The words of a text option that has no name. */
const NAME_WORDS = 6;

/** The player can choose again later, so the choice does not belong to the build. */
const NOT_FOR_GOOD = /\b(?:each|every) time\b|\bwhenever\b|\brests?\b|\buntil\b|\bminutes?\b|\bhours?\b|\bas an? (?:bonus )?action\b/i;

/** The sentence that asks: how many options the player takes, or 0. */
function pickCount (text) {
	const sentence = sentencesOf(text, READING.asWritten).find(line => ASKS.test(line));
	return sentence && !NOT_FOR_GOOD.test(sentence) ? numberOf(ASKS.exec(sentence).groups.count) : 0;
}

/** The first words of a text, as the name of an option that has none. */
function nameOfText (text) {
	const lines = sentences(text);
	const words = (lines[0] || "").replace(/[.:]$/, "").split(/\s+/);
	return nounIn(lines) || (words.length > NAME_WORDS ? `${words.slice(0, NAME_WORDS).join(" ")}…` : words.join(" "));
}

/** An entry of a list as {name, entries, isNamed?}, or null when it is no option. */
function optionOf (entry) {
	if (typeof entry === "string") return {name: nameOfText(entry), entries: [entry]};
	const entries = Array.isArray(entry?.entries) ? entry.entries : [entry?.entry].filter(text => typeof text === "string");
	return typeof entry?.name === "string" && entry.name && entries.length ? {name: entry.name.replace(/[.:]$/, ""), entries, isNamed: true} : null;
}

/** The options behind the sentence that asks: a list or a box of entries, or the named blocks that follow it. */
export function optionsBehind (entries) {
	const [next] = entries;
	const inside = next?.items || (next?.name ? null : next?.entries);
	const list = Array.isArray(inside) ? inside : entries.filter(entry => entry?.name);
	const options = list.map(optionOf);
	const isClear = options.length > 1 && options.length <= MAX_OPTIONS && options.every(option => option?.name);
	if (!isClear) return [];
	// The name is also the key of the choice.
	const names = new Set(options.map(option => option.name));
	return names.size === options.length ? options : [];
}

/** Whether an option gives a natural weapon or a better unarmed strike. */
function givesWeapon ({name, entries}) {
	const named = [{name, entries, feature: {}}];
	return naturalWeapons(named).length > 0 || betterStrikes(named, [], {}).length > 0;
}

/** The options of a trait or a feat with a natural weapon among them: {count, options: [{name, entries}]}, or null. */
export function weaponOptions (trait, depth = 0) {
	const entries = Array.isArray(trait?.entries) ? trait.entries : [];
	for (const [i, entry] of entries.entries()) {
		if (typeof entry === "string") {
			const count = pickCount(entry);
			const options = count ? optionsBehind(entries.slice(i + 1)) : [];
			if (options.length > count && options.some(givesWeapon)) return {count, options: options.map(({name, entries: own}) => ({name, entries: own}))};
		} else if (depth < MAX_DEPTH) {
			const inner = weaponOptions(entry, depth + 1);
			if (inner) return inner;
		}
	}
	return null;
}
