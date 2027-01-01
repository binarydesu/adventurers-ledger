// To which rules version the entries and the books of the data belong. Every list of options asks here.
// 5etools marks some entries with `edition`. Homebrew and many official entries have no mark, so for some kinds the version
// of the book and the newer prints count too.
import {parseUid, lc} from "../util.js";
import {getEntity} from "./data-index.js";

export const RULESETS = ["2014", "2024"];

const MARKS = {__proto__: null, one: "2024", classic: "2014"};

/** The rules version that an entry names itself, or null. */
export const markedVersion = ent => MARKS[ent.edition] || null;

/** The rules version of a book in the source list: "2014", "2024", "both", or null when the list does not say it. */
export const bookVersion = (idx, source) => idx.sourceById?.get(lc(source))?.edition || null;

/** Whether a book is of a rules version. A book that names none, or both, counts as an older one. */
export const isBookOf = (idx, source, ruleset) => (bookVersion(idx, source) === "2024") === (ruleset === "2024");

/** The 2024 rules can use older books, but a character of the 2014 rules has nothing from a book of the 2024 rules. */
export const isNewerBook = (version, ruleset) => ruleset === "2014" && version === "2024";

/** Whether an entry can be in a rules version, by its mark alone. One without a mark can be in both. */
export function fitsRuleset (ent, ruleset) {
	if (!ent) return false;
	const marked = markedVersion(ent);
	return !marked || !RULESETS.includes(ruleset) || marked === ruleset;
}

/** Whether one of the newer prints of an entity passes a test. The test gets the name and the source of each, "name|source". */
export const reprintPasses = (ent, test) => (Array.isArray(ent.reprintedAs) ? ent.reprintedAs : []).some(r => {
	const uid = typeof r === "string" ? r : r?.uid;
	return Boolean(uid) && test(uid);
});

const newerPrint = (idx, kind, uid) => getEntity(idx, kind, parseUid(uid).key);

/** Whether the data has a newer print with the mark of the 2024 rules. */
const hasMarkedPrint = (idx, ent, kind) => reprintPasses(ent, uid => {
	const print = newerPrint(idx, kind, uid);
	return Boolean(print) && markedVersion(print) === "2024";
});

/** Whether the data has a newer print of the 2024 rules, by its mark or by its book. */
const has2024Print = (idx, ent, kind) => reprintPasses(ent, uid => {
	const print = newerPrint(idx, kind, uid);
	return Boolean(print) && (markedVersion(print) === "2024" || bookVersion(idx, print.source) === "2024");
});

const isOf2024Book = (idx, ent) => bookVersion(idx, ent.source) === "2024";

/** When an entry without a mark is in a rules version, for the kinds that have a rule of their own. */
const WITHOUT_MARK = {
	__proto__: null,
	/** A feat of the 2024 rules has a category. */
	feat: {
		2014: (idx, ent) => !isOf2024Book(idx, ent),
		2024: (idx, ent) => Boolean(ent.category) || isOf2024Book(idx, ent),
	},
	/**
	 * The 2024 rules take an older background that has no new print. It gets their ability increases and an Origin feat, see
	 * collect/background.js. Each version has its own custom background.
	 */
	background: {
		2014: (idx, ent) => Boolean(ent._custom) || !isOf2024Book(idx, ent),
		2024: (idx, ent) => !ent._custom && (Array.isArray(ent.ability) || !has2024Print(idx, ent, "background")),
	},
	optionalfeature: {
		2014: (idx, ent) => !isOf2024Book(idx, ent),
		2024: (idx, ent) => !has2024Print(idx, ent, "optionalfeature"),
	},
};
/** All other kinds: the 2024 rules leave out what has a new print. */
const OTHER_KINDS = {
	2014: () => true,
	2024: (idx, ent, kind) => !hasMarkedPrint(idx, ent, kind),
};

/** Whether an entry of a kind belongs to a rules version: its mark says it, else the rule for its kind. */
export function entryFits (idx, ent, kind, ruleset) {
	if (!ent) return false;
	const marked = markedVersion(ent);
	if (marked) return marked === ruleset;
	return (WITHOUT_MARK[kind] || OTHER_KINDS)[ruleset](idx, ent, kind);
}

const SPELLS_2024 = new WeakMap();
function spellNames2024 (idx) {
	let names = SPELLS_2024.get(idx);
	if (!names) {
		names = new Set([...idx.spells.values()].filter(spell => isOf2024Book(idx, spell)).map(spell => lc(spell.name)));
		SPELLS_2024.set(idx, names);
	}
	return names;
}

/**
 * Whether a spell belongs to a rules version. Spells have no mark, so their book counts: a character of the 2014 rules has
 * no spell of a 2024 book, and one of the 2024 rules has no old print of a spell that a 2024 book has too.
 */
export function spellFitsRuleset (idx, spell, ruleset) {
	if (ruleset === "2014") return !isOf2024Book(idx, spell);
	return isOf2024Book(idx, spell) || !spellNames2024(idx).has(lc(spell.name));
}

/**
 * Whether a shop has an item for a rules version. Many items of the 2024 books have no mark, so the newer print and the
 * book count too. `exists(uid)` tells whether the data has an item, `yearOf(source)` gives the version of a book.
 */
export function isSoldIn (item, {ruleset, exists, yearOf}) {
	const marked = markedVersion(item);
	if (marked) return marked === ruleset;
	return ruleset === "2024" ? !reprintPasses(item, exists) : !isNewerBook(yearOf(item.source), "2014");
}

/** The rules versions under which a list shows an entry. Both, when no version takes it, so that it never disappears. */
const versionsWhere = fits => {
	const versions = RULESETS.filter(fits);
	return versions.length ? versions : RULESETS;
};

/** What `isSoldIn` asks the data. */
export const saleContext = idx => ({
	exists: uid => idx.items.has(lc(uid)) || idx.baseitems.has(lc(uid)),
	yearOf: source => bookVersion(idx, source),
});

export function itemVersions (idx, item) {
	const context = saleContext(idx);
	return versionsWhere(ruleset => isSoldIn(item, {...context, ruleset}));
}

export const spellVersions = (idx, spell) => versionsWhere(ruleset => spellFitsRuleset(idx, spell, ruleset));
