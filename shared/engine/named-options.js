// The options that the player picks once and for good from the text of a feat, a feature or an option: "You gain one of the
// following benefits of your choice." and then the benefits, each with a name. The picked ones are features of their own,
// with their values and their uses. state-picks.js and modes.js are for what the player can pick again later.
import {sentences} from "./feature-text.js";
import {numberOf} from "./number-words.js";
import {optionsBehind} from "./weapon-options.js";

const MAX_DEPTH = 3;
const COUNT = "(?<count>one|two|three)";
const WHEN_GAINED = "(?:when you (?:achieve|first gain|gain|select|choose|take|reach) [^,.]{3,60}, |at \\d+(?:st|nd|rd|th) level, )?";
/** What the options are. A damage type or a skill is no option with a text of its own, and an effect lasts for a moment. */
const THINGS = "(?:[a-z]+ )?(?:options|benefits|features|boons|gifts|curses|adaptations|blessings|constructions|traits|abilities|augmentations)";
/** The sentence that asks, in all its words. A condition, an action or a cost in it says that the player picks again each time. */
const ASKS = [
	`${WHEN_GAINED}you (?:can )?(?:gain|have|choose) (?:your choice of )?${COUNT} (?:of )?the following ${THINGS}(?: of your choice)?`,
	`${WHEN_GAINED}choose ${COUNT} of the following ${THINGS}(?: (?:for your [a-z]+|that [^,.]{3,60}))?`,
	`${WHEN_GAINED}choose ${COUNT} of the options below`,
	`you (?:can )?(?:choose|gain) ${COUNT} benefits? from the following list`,
	"you have a [a-z -]{3,60} of your choice from the options below",
	"you must choose (?<count>one) [a-z]{3,20} below and gain all the benefits of that [a-z]{3,20}",
].map(form => new RegExp(`^${form}$`, "i"));
/** Blocks of a list that is only there once for the character: "Spring. Your cantrip is ..., and your spells are ..." */
const OWN_SPELLS = /^your (?:cantrip|spells?) (?:is|are)\b/i;
/** The player can pick again, so the choice does not belong to the build. */
const PICKS_AGAIN = /\b(?:each|every) time\b|\bwhenever\b|\brests?\b|\buntil\b|\bminutes?\b|\bhours?\b|\b(?:re)?action\b|\bchange (?:your|this|the) choice\b/i;

/** How many options a text lets the player take for good, or 0. */
function countIn (text) {
	if (PICKS_AGAIN.test(text)) return 0;
	const asked = sentences(text).map(line => ASKS.map(form => form.exec(line.replace(/[.:]$/, ""))).find(Boolean)).find(Boolean);
	return asked ? numberOf(asked.groups?.count || "one") : 0;
}

/** The list with the question at `index` and the options behind it, as {count, options, rest}, or null. */
function readAt (entries, index) {
	const behind = entries.slice(index + 1);
	const isOfSpells = behind.length > 1 && behind.every(entry => entry?.name && OWN_SPELLS.test(entry.entries?.[0]));
	const count = isOfSpells ? 1 : countIn(entries[index]);
	const options = count ? optionsBehind(behind) : [];
	const isClear = options.length > count && options.every(({isNamed}) => isNamed);
	// The options are one list, or all named blocks behind the question.
	const rest = behind[0]?.name ? behind.filter(entry => !entry?.name) : behind.slice(1);
	return isClear ? {count, options, rest: [...entries.slice(0, index + 1), ...rest]} : null;
}

function read (entries, depth = 0) {
	if (!Array.isArray(entries) || depth > MAX_DEPTH) return null;
	for (const [i, entry] of entries.entries()) {
		if (typeof entry === "string") {
			const found = readAt(entries, i);
			if (found) return found;
			continue;
		}
		const inner = read(entry?.entries, depth + 1);
		if (inner) return {...inner, rest: entries.map((one, at) => (at === i ? {...entry, entries: inner.rest} : one))};
	}
	return null;
}

const known = new WeakMap();
/** {count, options: [{name, entries}], rest}, or null. `rest` are the entries without the options. */
export function namedOptions (ent) {
	const entries = ent?.entries;
	if (!Array.isArray(entries)) return null;
	if (!known.has(entries)) known.set(entries, read(entries));
	return known.get(entries);
}

/** What a feature gives itself, without the options in its text. */
export const ownEntries = ({entries, withoutOptions}) => withoutOptions ?? entries;
