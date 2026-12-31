// The same fixed skill or tool from the species, the background and the first class. In the 2014 rules, the player takes
// another one of the same kind instead (PHB 2014, chapter 4, "Proficiencies"). The 2024 rules have no such rule.
import {displayName, slug} from "../../util.js";
import {grantChoice} from "./proficiency-options.js";
import {ruleFor} from "../rule-differences.js";

const LABELS = {skill: "choice.replaceSkill", tool: "choice.replaceTool"};
/** What a new character starts with. */
const PLACES = ["species", "background", "class"];

/** The first origin of each place that gives a fixed proficiency. A source with an `id` is an Answer of the player. */
function placesOf (sources) {
	const fixed = sources.filter(({id}) => !id).map(({origin}) => origin);
	const atStart = fixed.filter(origin => origin?.type !== "class" || origin.charLevel === 1);
	return PLACES.map(type => atStart.find(origin => origin?.type === type)).filter(Boolean);
}

/** The Decision stands in the step of the background, or of the species if the background does not give the proficiency. */
const stepOrigin = places => places.find(origin => origin.type === "background") ?? places[0];

/** Asks for the replacements. It comes after the levels, when all fixed proficiencies of a new character are known. */
export function addReplacements ({rules, notes, decisions, proficiencies}) {
	for (const [key, sources] of [...proficiencies.sources]) {
		const [kind, value] = key.split(/:(.+)/);
		const places = LABELS[kind] ? placesOf(sources) : [];
		if (places.length < 2) continue;
		const name = displayName(value);
		if (ruleFor(rules.ruleset, "sameProficiencyTwice") === "note") {
			notes.add("warn.sameTwice", {name, places: places.map(origin => origin.name).join(", ")});
			continue;
		}
		const {count, options} = grantChoice(rules, kind, ["any", places.length - 1]);
		const [id, origin] = [`replace:${kind}:${slug(value)}`, stepOrigin(places)];
		const picked = decisions.choose({id, type: "pick", labelKey: LABELS[kind], params: {name, count}, count, options, origin, replaces: places});
		for (const other of picked) proficiencies.grant(kind, other, {id, origin});
	}
}
