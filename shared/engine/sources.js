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

/** Default whitelist suggestion for a ruleset (DM can edit). */
export function defaultCoreSources (ruleset) {
	return ruleset === "2024" ? ["XPHB", "XDMG"] : ["PHB", "DMG", "XGE", "TCE"];
}
