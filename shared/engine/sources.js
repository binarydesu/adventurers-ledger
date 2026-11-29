// Source (book) filtering and ruleset (2014 vs 2024) fitting.

const lc = s => String(s ?? "").toLowerCase();

export const RULESETS = ["2014", "2024"];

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
		if (Array.isArray(ent.reprintedAs) && idxLookup) {
			return !ent.reprintedAs.some(r => {
				const uid = typeof r === "string" ? r : r?.uid;
				const hit = uid ? idxLookup(uid) : null;
				return hit?.edition === "one";
			});
		}
		return true;
	}
	if (ruleset === "2014") return ed !== "one";
	return true;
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
