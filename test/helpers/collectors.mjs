// The collectors of the rules engine without an evaluation, for the tests of one of them.
import {ClassProgress} from "../../shared/engine/collect/class-progress.js";
import {DecisionList} from "../../shared/engine/collect/decision-list.js";
import {GrantedSpells} from "../../shared/engine/collect/granted-spells.js";
import {Notes} from "../../shared/engine/collect/notes.js";
import {rulesOf} from "../../shared/engine/collect/rules.js";

/** The first collectors of a character. All others need them. */
export function baseCollectors (char, idx) {
	const rules = rulesOf(char, idx);
	const notes = new Notes();
	return {rules, notes, decisions: new DecisionList(rules, notes), classes: new ClassProgress(idx)};
}

export function spellsFor (char, idx) {
	const base = baseCollectors(char, idx);
	return {...base, spells: new GrantedSpells(base)};
}
