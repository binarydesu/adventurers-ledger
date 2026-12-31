// The sources (books) that a party or a server allows.
import {lc} from "../util.js";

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
