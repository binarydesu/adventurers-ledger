// The conditions that a figure can have. The sheet and the initiative list offer the same ones.
import {fitsRuleset} from "./sources.js";

const lc = s => String(s ?? "").toLowerCase();
const BOOK = {2014: "PHB", 2024: "XPHB"};

/** The conditions of a rules version, and those of the homebrew that fit it, by name. */
export function conditionsFor (idx, ruleset) {
	const offered = c => c.source === BOOK[ruleset] || (Boolean(idx.sourceById.get(lc(c.source))?.homebrew) && fitsRuleset(c, ruleset));
	return [...idx.conditions.values()].filter(offered).sort((a, b) => a.name.localeCompare(b.name));
}
