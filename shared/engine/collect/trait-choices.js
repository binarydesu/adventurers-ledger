// The options that the text of a trait or a feat gives for good. The player picks them once, and each one is a feature of
// its own with the values in its text.
import {slug, summarizeEntries} from "../../util.js";
import {traitOptions} from "../species.js";
import {namedOptions} from "../named-options.js";
import {weaponOptions} from "../weapon-options.js";

/** The lists of options in the text: [{level, count, options}]. */
function optionLists (trait) {
	const byLevel = traitOptions(trait);
	if (byLevel.length) return byLevel.map(list => ({count: 1, ...list}));
	const withWeapon = weaponOptions(trait);
	return withWeapon ? [{level: 1, ...withWeapon}] : [];
}

/**
 * Opens the Decision for the options that the text of a feature gives for good, see named-options.js. `feature` is the one
 * of the sheet, and `about` is {idPrefix, classKey?, flags}. The picked options are features of their own.
 */
export function chooseNamedOptions (ent, feature, {idPrefix, classKey = null, flags = {}}, {decisions, features, values, grants}) {
	const {count, options, rest} = namedOptions(ent) || {};
	if (!count) return;
	const {origin} = feature;
	feature.withoutOptions = rest;
	const byValue = new Map(options.map(option => [slug(option.name), option]));
	const picked = decisions.choose({
		id: `${idPrefix}:option:${slug(ent.name)}`, type: "pick", count, params: {count, name: ent.name}, labelKey: "choice.featureOption",
		origin: {...origin, feature: ent.name},
		options: [...byValue].map(([value, {name, entries}]) => ({value, label: name, source: ent.source, summary: summarizeEntries(entries, 200)})),
	});
	feature.picked = picked.map(value => byValue.get(value).name);
	for (const value of picked) {
		const option = {...byValue.get(value), source: ent.source, level: ent.level, className: ent.className};
		features.add(option, origin, {...flags, traitOption: true, hiddenInList: true});
		values.addFromText(option, classKey);
		grants.addFromText(option, `${idPrefix}:option:${value}`, origin);
		grants.addResistanceFromText(option, `${idPrefix}:option:${value}`, origin);
	}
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
