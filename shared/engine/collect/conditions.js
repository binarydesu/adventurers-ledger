// What the conditions of a character do now. An immunity takes a condition's effect away, and a condition such as
// Petrified gives defenses of its own.
import {displayName, lc} from "../../util.js";
import {CONDITION_RULES} from "../curated.js";
import {clampInt} from "../numbers.js";
import {DEFENSE_KINDS} from "../own-defenses.js";
import {conditionRules} from "../roll-mods.js";

const EXHAUSTION = "exhaustion";
const idOf = key => lc(String(key).split("|")[0]);

/**
 * Reads the conditions and gives their defenses to `lasting` (LastingValues), so it comes after all other defenses. Returns
 * - `conditionRules`: what the conditions do, see roll-mods.js
 * - `exhaustion`: the level that counts, 0 with an immunity
 * - `immuneTo`: the conditions without an effect, as {name, note, by}. `by` are the names of what gives the immunity.
 */
export function readConditions ({char: {state}, idx, ruleset}, lasting) {
	const nameOf = key => idx.conditions?.get(key)?.name || displayName(String(key).split("|")[0]);
	const keys = Array.isArray(state?.conditions) ? state.conditions : [];
	const isImmune = key => lasting.conditionImmune.has(idOf(key));
	const table = CONDITION_RULES[ruleset] || CONDITION_RULES["2024"];
	for (const key of keys.filter(one => !isImmune(one) && Object.hasOwn(table, idOf(one)))) {
		const rule = table[idOf(key)];
		for (const kind of DEFENSE_KINDS) for (const value of rule[kind] || []) lasting.addDefense(kind, value, nameOf(key));
	}
	const level = clampInt(state?.exhaustion, 0, 10, 0);
	const exhaustion = isImmune(EXHAUSTION) ? 0 : level;
	const without = [...keys.filter(isImmune).map(key => [nameOf(key), idOf(key)]), ...(level > exhaustion ? [[displayName(EXHAUSTION), EXHAUSTION]] : [])];
	return {
		conditionRules: conditionRules({conditions: keys.filter(key => !isImmune(key)), exhaustion}, ruleset, nameOf),
		exhaustion,
		immuneTo: without.map(([name, id]) => ({name, note: "immune", by: lasting.sourcesOf("conditionImmune", id)})),
	};
}
