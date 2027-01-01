// The version of the rules in the lists of the sheet. A list starts with the version of the character, and the filter
// brings back the other one. A row names its versions in `values.rules`. Plain functions, so tests can run them.
import {RULESETS} from "../../../shared/engine/rules-version.js";
import {pickedAs, rowMatches} from "./filter-logic.js";

/** The state of the rules filter at the start: only the entries of these rules. */
export const rulesDefault = ruleset => (RULESETS.includes(ruleset) ? {rules: {[ruleset]: "in"}} : {});

export const withoutRules = ({rules: _rules, ...others}) => others;

/** Whether a row passes the picked versions. This group always counts, also when the other groups combine with "or". */
export const matchesRules = (row, picked) => !picked || !row.values?.rules || rowMatches(row, {rules: picked}, null, "and");

/** The version that the picked state hides, for the hint: the first one that it does not include. */
export const otherRules = picked => RULESETS.find(ruleset => pickedAs(picked || {}, ruleset) !== "in");

/** How many of the rows that `found` lets through only the rules filter hides. */
export const rulesHidden = (rows, state, found) => rows.filter(row => found(row) && !matchesRules(row, state.rules)).length;

/** The filter group, when the list has a ruleset and an entry that is not in both. */
export function rulesFilter (rows, t, ruleset) {
	if (!RULESETS.includes(ruleset) || !rows.some(row => row.values?.rules?.length === 1)) return [];
	return [{id: "rules", label: t("filter.rules"), options: RULESETS.map(value => ({value, label: value}))}];
}

/** The versions of an entry of the monster list: its own mark (see monsterListRows), else the year of its book. */
export function listedRules (entry, year) {
	if (entry.rules) return [entry.rules];
	return year === "2024" ? ["2024"] : RULESETS;
}

/** A short list of suggestions: the entries of these rules, and how many the other rules would add. `rulesOf(entry)` names them. */
export function splitByRules (entries, ruleset, rulesOf) {
	const picked = rulesDefault(ruleset).rules;
	const fitting = entries.filter(entry => matchesRules({values: {rules: rulesOf(entry)}}, picked));
	return {fitting, others: entries.length - fitting.length};
}
