// The steps of the builder, and the step where a Decision stands.
import {rootOf} from "../../../shared/engine/decisions.js";

export const STEPS = ["class", "background", "species", "abilities", "equipment", "spells", "details", "review"];

/** The key of the name of a step in en.js. The books of the 2014 rules have races, and those of 2024 have species. */
export const stepLabel = (step, ruleset) => `builder.step.${step === "species" && ruleset === "2014" ? "race" : step}`;

/** The featureType of the Pact Boon. Many invocations ask for one, so the player chooses it before them. */
const PACT_BOON = "PB";
/** Pools in the order in which a player can answer them. */
export const inOrder = pools => [...pools.filter(p => p.types?.includes(PACT_BOON)), ...pools.filter(p => !p.types?.includes(PACT_BOON))];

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
