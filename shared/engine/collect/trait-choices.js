// The options that the text of a trait or a feat gives for good. The player picks them once, and each one is a feature of
// its own with the values in its text.
import {slug, summarizeEntries} from "../../util.js";
import {traitOptions} from "../species.js";
import {weaponOptions} from "../weapon-options.js";

/** The lists of options in the text: [{level, count, options}]. */
function optionLists (trait) {
	const byLevel = traitOptions(trait);
	if (byLevel.length) return byLevel.map(list => ({count: 1, ...list}));
	const withWeapon = weaponOptions(trait);
	return withWeapon ? [{level: 1, ...withWeapon}] : [];
}

/**
 * Opens a Decision for each list that the character has at its level, and adds what the player picked. `idPrefix` starts
 * the ids of the Decisions, and `flags` goes to each feature.
 */
export function chooseTraitOptions (trait, origin, {idPrefix, source, flags}, {rules, decisions, features, values}) {
	const taken = new Set();
	for (const {level, count, options} of optionLists(trait)) {
		if (rules.level < level) continue;
		const left = new Map(options.map(o => [slug(o.name), o]).filter(([value]) => !taken.has(value)));
		const picked = decisions.choose({
			id: `${idPrefix}:option:${slug(trait.name)}:${level}`,
			type: "pick",
			count,
			params: {count, name: trait.name, level},
			labelKey: level > 1 ? "choice.featureOptionLevel" : "choice.featureOption",
			origin: {...origin, feature: trait.name},
			options: [...left].map(([value, o]) => ({value, label: o.name, source, summary: summarizeEntries(o.entries, 200)})),
		});
		for (const value of picked) {
			taken.add(value);
			const option = {...left.get(value), source};
			features.add(option, origin, {...flags, traitOption: true});
			values.addFromText(option, null, {isSpecies: Boolean(flags.speciesTrait)});
		}
	}
}
