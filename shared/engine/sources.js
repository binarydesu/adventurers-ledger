// Source (book) filtering and ruleset (2014 vs 2024) fitting.
import {parseUid, lc} from "../util.js";
import {getEntity} from "./data-index.js";

export const RULESETS = ["2014", "2024"];

/** The kinds of entries that the content policy of a server can switch off. */
export const POLICY_KINDS = ["class", "subclass", "race", "background", "feat", "optionalfeature", "spell", "item", "baseitem", "monster"];

/**
 * A source id as in 5etools and in homebrew ("Brew+", "Herbs&Potions"). The upload of homebrew, the content settings,
 * the backup and the import of a blocklist use this one rule: a source that one of them takes must work in all.
 */
export const SOURCE_ID_RE = /^[A-Za-z0-9_\-.:'()&+! ]{1,80}$/;

/**
 * @param {{mode?: "all"|"whitelist"|"blacklist", list?: string[]}} [policy]
 * @returns {(source: string) => boolean}
 */
export function makeSourceFilter (policy) {
	const mode = policy?.mode || "all";
	const set = new Set((policy?.list || []).map(lc));
	if (mode === "whitelist") return src => set.has(lc(src));
	if (mode === "blacklist") return src => !set.has(lc(src));
	return () => true;
}

/** Whether one of the newer prints of an entity passes a test. The test gets the name and the source of each, "name|source". */
export const reprintPasses = (ent, test) => (Array.isArray(ent.reprintedAs) ? ent.reprintedAs : []).some(r => {
	const uid = typeof r === "string" ? r : r?.uid;
	return Boolean(uid) && test(uid);
});

/**
 * Whether an entity belongs to a ruleset. 5etools marks entities with `edition`:
 * "one" (2024 rules) or "classic" (2014 rules); unmarked entities work with both.
 * An unmarked entity that was reprinted as a 2024 version is hidden in 2024 mode.
 */
export function fitsRuleset (ent, ruleset, idxLookup) {
	if (!ent) return false;
	const ed = ent.edition;
	if (ruleset === "2024") {
		if (ed === "one") return true;
		if (ed === "classic") return false;
		return !idxLookup || !reprintPasses(ent, uid => idxLookup(uid)?.edition === "one");
	}
	if (ruleset === "2014") return ed !== "one";
	return true;
}

const SPELLS_2024 = new WeakMap();
function spellNames2024 (idx) {
	let set = SPELLS_2024.get(idx);
	if (!set) {
		set = new Set();
		for (const sp of idx.spells.values()) if (idx.sourceById.get(lc(sp.source))?.edition === "2024") set.add(lc(sp.name));
		SPELLS_2024.set(idx, set);
	}
	return set;
}

/**
 * Spells of the other edition are hidden: 2024 books in 2014 games, and in 2024 games the 2014 versions of spells
 * that were reprinted in a 2024 book.
 */
export function spellFitsRuleset (idx, sp, ruleset) {
	const ed = idx.sourceById.get(lc(sp.source))?.edition;
	if (ruleset === "2014") return ed !== "2024";
	if (ed === "2024") return true;
	return !spellNames2024(idx).has(lc(sp.name));
}

/** Whether the data has a version of an entity for the 2024 rules. */
export const has2024Print = (idx, ent, kind) => reprintPasses(ent, uid => {
	const hit = getEntity(idx, kind, parseUid(uid).key);
	return Boolean(hit) && (hit.edition === "one" || idx.sourceById.get(lc(hit.source))?.edition === "2024");
});

/**
 * Backgrounds per ruleset. 2014: everything outside 2024 books. 2024: 2024 backgrounds, and older ones
 * that have no 2024 reprint (they get the 2024 ability increases and an Origin feat, see collect/background.js).
 * Each edition has its own custom background.
 */
export function backgroundFits (idx, ent, ruleset) {
	if (ent.edition === "one") return ruleset === "2024";
	if (ent.edition === "classic") return ruleset === "2014";
	if (ent._custom) return ruleset === "2014";
	if (ruleset === "2014") return idx.sourceById.get(lc(ent.source))?.edition !== "2024";
	return Array.isArray(ent.ability) || !has2024Print(idx, ent, "background");
}

/**
 * The ids of all sources of one rules year ("2014" or "2024"), for the buttons in the source lists. A source
 * with content of both years counts for each. Unearthed Arcana (playtest material) stays out. The caller
 * removes sources that its list does not offer.
 */
export function sourcesOfEdition (sources, year) {
	return (sources || []).filter(s => s.group !== "ua" && (s.edition === year || s.edition === "both")).map(s => s.id);
}

/** `list` with `more` added. A source stays in the list once, whatever its case. */
export function addSources (list, more) {
	const out = [...(list || [])];
	const have = new Set(out.map(lc));
	for (const id of more) {
		if (have.has(lc(id))) continue;
		have.add(lc(id));
		out.push(id);
	}
	return out;
}

/** Default whitelist suggestion for a ruleset (DM can edit). */
export function defaultCoreSources (ruleset) {
	// With the Monster Manual: the sources of a party also decide which companions and Wild Shape forms show.
	return ruleset === "2024" ? ["XPHB", "XDMG", "XMM"] : ["PHB", "DMG", "MM", "XGE", "TCE"];
}

const HANDBOOKS = {__proto__: null, "2014": "phb", "2024": "xphb"};

/** 0 for the handbook of a rules version, 1 for its other core books, 2 for all other books. */
function rankOf (source, ruleset) {
	const id = lc(source);
	if (id === HANDBOOKS[ruleset]) return 0;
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
