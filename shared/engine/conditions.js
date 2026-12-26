// The conditions that a figure can have. The box on the sheet and the initiative list offer the same ones.
import {displayName, entKey} from "../util.js";
import {fitsRuleset, makeSourceFilter} from "./sources.js";

const lc = s => String(s ?? "").toLowerCase();
const BOOK = {2014: "PHB", 2024: "XPHB"};

/** The conditions of a rules version, and those of the homebrew that fits it and that `policy` allows, by name. */
export function conditionsFor (idx, {ruleset, policy}) {
	const allowed = makeSourceFilter(policy);
	const ofHomebrew = c => Boolean(idx.sourceById.get(lc(c.source))?.homebrew) && allowed(c.source) && fitsRuleset(c, ruleset);
	return [...idx.conditions.values()].filter(c => c.source === BOOK[ruleset] || ofHomebrew(c)).sort((a, b) => a.name.localeCompare(b.name));
}

/** The name of a stored condition. The data can lack it, for example homebrew that is gone. */
export const conditionName = (idx, key) => idx?.conditions.get(key)?.name || displayName(String(key).split("|")[0]);

/**
 * What a list of conditions offers: [{key, name, entity}]. A condition of `value` that is not in the list for these
 * rules is there too, in the place of one with the same name, so that the user can remove it.
 */
export function conditionChoices (idx, {ruleset, policy, value = []}) {
	const list = conditionsFor(idx, {ruleset, policy}).map(c => ({key: entKey(c.name, c.source), name: c.name, entity: c}));
	const known = new Set(list.map(c => c.key));
	const other = value.filter(key => !known.has(key)).map(key => ({key, name: conditionName(idx, key), entity: idx.conditions.get(key) || null}));
	const names = new Set(other.map(c => lc(c.name)));
	return [...list.filter(c => value.includes(c.key) || !names.has(lc(c.name))), ...other].sort((a, b) => a.name.localeCompare(b.name));
}
