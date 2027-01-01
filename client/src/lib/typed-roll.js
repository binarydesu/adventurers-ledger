// What a user types into the dice roller of a 5etools site: "2d6+3", "/r 2d6+3" or "Fire: 2d6+3".
import {parseDice} from "../../../shared/dice.js";

/** {expression, label} for `roll`, or null for what only the site knows, such as "/help", "#macro" or "4d6dl1". */
export function typedRoll (text) {
	const [, label, expression] = /^(?:([^:]*):)?(.*)$/.exec(text.trim().replace(/^\/r(?:oll)?\s+/i, "")) || [];
	try {
		parseDice(expression);
	} catch {
		return null;
	}
	return {expression: expression.trim(), label: label?.trim() || expression.trim()};
}
