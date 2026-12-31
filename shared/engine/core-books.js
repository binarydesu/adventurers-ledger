// The core books of each rules version, and the choice between the same thing from several books.
import {lc} from "../util.js";
import {RULESETS} from "./rules-version.js";

const BOOKS = {
	__proto__: null,
	2014: {handbook: "PHB", guide: "DMG", others: ["MM", "XGE", "TCE"]},
	// With the Monster Manual: the sources of a party also decide which companions and Wild Shape forms show.
	2024: {handbook: "XPHB", guide: "XDMG", others: ["XMM"]},
};
const booksOf = ruleset => BOOKS[ruleset === "2024" ? "2024" : "2014"];

/** The source of the Player's Handbook of a rules version. */
export const handbookOf = ruleset => booksOf(ruleset).handbook;

/** The source of the Dungeon Master's Guide of a rules version. */
export const guideOf = ruleset => booksOf(ruleset).guide;

/** The sources of the core books of a rules version. A new party starts with them, and the DM can change the list. */
export function defaultCoreSources (ruleset) {
	const {handbook, guide, others} = booksOf(ruleset);
	return [handbook, guide, ...others];
}

/** 0 for the handbook of a rules version, 1 for its other core books, 2 for all other books. */
function rankOf (source, ruleset) {
	const id = lc(source);
	if (id === lc(handbookOf(ruleset))) return 0;
	return defaultCoreSources(ruleset).some(core => lc(core) === id) ? 1 : 2;
}

/** Whether a source is a core book of any rules version. */
export const isCoreBook = source => RULESETS.some(ruleset => rankOf(source, ruleset) < 2);

/** Sorts entries by name. Of the same name, the one of the core books of the rules version stands first. */
export const coreFirst = ruleset => (a, b) => a.name.localeCompare(b.name) || rankOf(a.source, ruleset) - rankOf(b.source, ruleset)
	|| a.source.localeCompare(b.source);

/** The items of `list` from the best books in it: the handbook, else the other core books, else all. */
export function onlyCore (list, ruleset, sourceOf) {
	const ranks = list.map(item => rankOf(sourceOf(item), ruleset));
	const best = Math.min(...ranks);
	return list.filter((_, i) => ranks[i] === best);
}
