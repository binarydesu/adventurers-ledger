// Where a number of the sheet comes from. A value is the sum of its parts, and each part says what gives it. So the sheet
// can name the reason of each bonus and each penalty, and the reasons always add up to the number.
import {sum} from "./numbers.js";

/**
 * A part is {name, value} for something that has a name in the data or from the player, such as "Ring of Protection",
 * and {label, value} for a word of the app: "ability.dex", "base", "proficiency", "halfProficiency", "expertise",
 * "advantage", "disadvantage", "skill" or "custom". `from` names the feature that lets an attack use another ability.
 */
export const named = (name, value) => ({name, value});
export const labeled = (label, value) => ({label, value});

export const totalOf = parts => sum(parts.map(({value}) => value));

/** The parts that change the number. */
export const shownParts = parts => parts.filter(({value}) => value);

/** The proficiency bonus as a part. `times` is 1, 2 with Expertise, or 0.5. */
export function proficiencyPart (value, times = 1) {
	if (times === 0.5) return labeled("halfProficiency", value);
	return labeled(times === 2 ? "expertise" : "proficiency", value);
}
