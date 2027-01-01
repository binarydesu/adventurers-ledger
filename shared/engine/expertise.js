// Expertise: the Pools for it, from the features of classes and from grants of the data.
import {displayName, slug} from "../util.js";
import {EXPERTISE_FEATURES, matchesRuleOfOwner} from "./curated.js";
import {toolsForExpertise} from "./tools.js";

/**
 * Opens the Pools and returns the skills and tools that the player picked. One Pool has the picks among all proficient skills. A
 * feature with a list of its own has a Pool of its own. `named` are the named features, `grants` have a `count`,
 * `proficient` are the names of the skills, and `optionOf(skill)` makes an option.
 */
export function pickExpertise ({named, grants, proficient, tools, ruleset, optionOf}, addPool) {
	const rules = named.map(n => EXPERTISE_FEATURES.find(rule => matchesRuleOfOwner(rule, {...n, ruleset}))).filter(Boolean);
	const free = [...rules.filter(rule => !rule.from), ...grants];
	const picked = [];
	const open = (id, limit, skills, more = []) => {
		picked.push(...addPool({id, kind: "expertise", labelKey: "pool.expertise", limit, options: [...skills.map(optionOf), ...more]}));
	};
	// Only some texts offer a tool too: "one of your skill proficiencies and your proficiency with thieves' tools".
	const offered = [...new Set(named.filter(n => rules.some(rule => rule.feature === n.name)).flatMap(n => toolsForExpertise(n.feature.entries)))];
	const toolOptions = offered.filter(tool => tools.has(tool)).map(tool => ({value: tool, label: displayName(tool)}));
	const limit = free.reduce((n, {count}) => n + count, 0);
	if (limit) open("expertise", limit, proficient, toolOptions);
	rules.filter(rule => rule.from).forEach((rule, i) => {
		const skills = rule.grantsProficiency ? rule.from : proficient.filter(skill => rule.from.includes(skill));
		open(`expertise:${slug(rule.feature)}:${i}`, rule.count, skills);
	});
	return picked;
}
