// The hit points of a character: what a level gives without a roll, the maximum and the hit dice.
import {ruleFor} from "./rule-differences.js";

/** The fixed value of the rules for a hit die: 5 for a d8. */
export const averageHp = faces => Math.floor(faces / 2) + 1;

/**
 * The maximum of the hit points: {max, whole, levels}. `whole` is the maximum without exhaustion, which a long rest can
 * lower. `levels` has the die or the fixed value of each level.
 */
export function hitPoints ({hpLevelRolls, mod, effects, classes, totalLevel, ruleset, exhaustion, modifier}) {
	let total = 0;
	for (const level of hpLevelRolls) total += Math.max(1, level.value + mod.con);
	for (const {rule, named} of effects) {
		const classLevel = classes.find(c => c.key === named.classKey)?.level || 0;
		total += (rule.hpPerLevel || 0) * totalLevel + (rule.hpPerClassLevel || 0) * classLevel + (rule.hpFlat || 0) + (rule.hpOfLevels || 0) * mod.con;
	}
	total += modifier("hp");
	const atLeastOne = n => Math.max(totalLevel ? 1 : 0, n);
	const halved = exhaustion >= ruleFor(ruleset, "exhaustion").halfHitPoints;
	return {max: atLeastOne(halved ? Math.floor(total / 2) : total), whole: atLeastOne(total), levels: hpLevelRolls};
}

/** The hit dice by their size, such as {d8: 3, d10: 1}. `effects` can have more of them. */
export function hitDice (hpLevelRolls, effects = []) {
	const dice = {};
	for (const {faces} of hpLevelRolls) dice[`d${faces}`] = (dice[`d${faces}`] || 0) + 1;
	for (const {rule: {hitDie}} of effects) if (hitDie) dice[`d${hitDie}`] = (dice[`d${hitDie}`] || 0) + 1;
	return dice;
}
