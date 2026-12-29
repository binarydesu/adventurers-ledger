// Expertise: the Pools for it, from the features of classes and from grants of the data.
import {slug} from "../util.js";
import {EXPERTISE_FEATURES, matchesRule} from "./curated.js";

/**
 * Opens the Pools and returns the skills that the player picked. One Pool has the picks among all proficient skills. A
 * feature with a list of its own has a Pool of its own. `named` are the named features, `grants` have a `count`,
 * `proficient` are the names of the skills, and `optionOf(skill)` makes an option.
 */
export function pickExpertise ({named, grants, proficient, ruleset, optionOf}, addPool) {
	const rules = named.map(n => EXPERTISE_FEATURES.find(rule => matchesRule(rule, {...n, ruleset}))).filter(Boolean);
	const free = [...rules.filter(rule => !rule.from), ...grants];
	const picked = [];
	const open = (id, limit, skills) => {
		picked.push(...addPool({id, kind: "expertise", labelKey: "pool.expertise", limit, options: skills.map(optionOf)}));
	};
	const limit = free.reduce((n, {count}) => n + count, 0);
	if (limit) open("expertise", limit, proficient);
	rules.filter(rule => rule.from).forEach((rule, i) => {
		const skills = rule.grantsProficiency ? rule.from : proficient.filter(skill => rule.from.includes(skill));
		open(`expertise:${slug(rule.feature)}:${i}`, rule.count, skills);
	});
	return picked;
}
