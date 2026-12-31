// The checks with tools: for each tool that the character is proficient with or carries, the value with each ability. The rules
// leave the ability to the DM (2014) or name the usual one (2024), so the player can change it.
import {named as part, proficiencyPart, shownParts, totalOf} from "../parts.js";
import {rollField} from "../proficiency.js";
import {isTool, toolAbility} from "../tools.js";
import {lc} from "../../util.js";
import {checkParts, fromTexts, halfWithoutSkill} from "./checks.js";
import {abilityPart} from "./form.js";

const PHYSICAL = ["str", "dex", "con"];

/** The proficiency bonus in a check with a tool, as parts. `level` is 0, 1, or 2 with Expertise. */
function bonusParts (facts, ability, level) {
	const {pb, effects} = facts;
	if (!level) {
		// The 2014 Remarkable Athlete gives half of the bonus, rounded up, for each check of the body without a proficiency.
		const athlete = PHYSICAL.includes(ability) && effects.find(({rule}) => rule.remarkableAthlete);
		return [athlete ? part(athlete.named.name, Math.ceil(pb / 2)) : halfWithoutSkill(facts, ability)];
	}
	const doubled = level === 1 && effects.find(({rule}) => rule.toolTimes);
	return doubled ? [proficiencyPart(pb), part(doubled.named.name, pb * (doubled.rule.toolTimes - 1))] : [proficiencyPart(level * pb, level)];
}

function toolCheck (facts, ability, level) {
	const bonus = bonusParts(facts, ability, level);
	const parts = [abilityPart(facts, ability), ...bonus, ...checkParts(facts), ...fromTexts(facts, ability)];
	const total = totalOf(parts);
	const value = totalOf(bonus);
	return {total, parts: shownParts(parts), ...rollField(facts, "dice", total, {bonus: value, times: value / facts.pb})};
}

/** [{name, level, ability, checks}]. `ability` is the usual one, and `checks` has the value with each ability. */
export function toolChecks (facts) {
	const {idx, prof, abilities, inventory} = facts;
	const carried = inventory.filter(({item, entry}) => isTool(item) && entry.qty !== 0).map(({item}) => lc(item.name));
	return [...new Set([...prof.tools, ...carried])].sort().map(name => {
		const level = prof.tools.has(name) ? 1 + Number(prof.expertTools.has(name)) : 0;
		return {name, level, ability: toolAbility(idx, name), checks: Object.fromEntries(abilities.map(ab => [ab, toolCheck(facts, ab, level)]))};
	});
}
