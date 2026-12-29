// Proficiency Dice, a variant of the rules: a die takes the place of the proficiency bonus in ability checks, attack
// rolls and saving throws. Save DCs and passive values keep the bonus. Each value of the sheet keeps its number with the
// bonus, and the roll stands beside it as a text such as "+3+1d4". `fmtMod` and `d20Expr` take the number or the text.

/** The die for a bonus: +2 is a d4, +3 is a d6, up to +6 with a d12. */
export const proficiencyDie = pb => `1d${2 * pb}`;

/**
 * The roll for `total`, a number that has the proficiency bonus in it. Each of `parts` is one such bonus:
 * {bonus, times}. A double bonus is two dice. Half of it is one die with half as many sides, which is the same as half
 * of the roll, rounded up. null when there is no bonus in the number.
 */
export function proficiencyRoll (pb, total, parts) {
	const dice = new Map();
	let flat = total;
	for (const {bonus, times} of parts) {
		if (!bonus) continue;
		flat -= bonus;
		const [count, faces] = times === 0.5 ? [1, pb] : [times, 2 * pb];
		dice.set(faces, (dice.get(faces) || 0) + count);
	}
	if (!dice.size) return null;
	return `${flat ? `${flat > 0 ? "+" : ""}${flat}` : ""}${[...dice].map(([faces, count]) => `+${count}d${faces}`).join("")}`;
}

/** The field `key` with this roll, for a row of the sheet: {[key]: "+3+1d4"}. Without Proficiency Dice there is no field. */
export function rollField ({pb, variants}, key, total, ...parts) {
	const text = variants.proficiency === "dice" ? proficiencyRoll(pb, total, parts) : null;
	return text ? {[key]: text} : {};
}

/** What `proficiencyRoll` gives, for data that comes from somewhere else. */
export const PROFICIENCY_ROLL_RE = /^(?:[+-]\d{1,3})?(?:\+\d{1,2}d\d{1,2}){1,3}$/;
