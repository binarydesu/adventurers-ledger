// The steps of the builder, and the step where a Decision stands.
import {rootOf} from "../../../shared/engine/decisions.js";

export const STEPS = ["class", "background", "species", "abilities", "equipment", "spells", "details", "review"];

/** A Decision that starts with something from the DM, also behind a feat or an option. It stands in the part "From your DM". */
export const isExtra = c => rootOf(c)?.type === "extra";

/** Which builder step a choice or pool belongs to. */
export function stepOf (c) {
	if (isExtra(c)) return "spells";
	if (c.id === "species:traits") return "species";
	if (c.withSpell || c.kind === "spell" || c.kind === "optionalfeature" || c.kind === "mastery" || c.kind === "expertise") return "spells";
	if (c.id === "abilities") return "abilities";
	if (c.id === "species") return "species";
	if (c.id === "background") return "background";
	// A feat belongs to what gave it, also when another feat gave it. What an option gives stays beside the options.
	let root = c.origin || {};
	while (root.type === "feat" && root.from) root = root.from;
	if (root.type === "species") return "species";
	if (root.type === "background") return "background";
	if (root.type === "optionalfeature") return "spells";
	return "class";
}
