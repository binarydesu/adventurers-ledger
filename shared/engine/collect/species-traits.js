// The traits of a species that the player chooses: from a Pool of traits, or from a list in the text of one trait.
import {slug, summarizeEntries} from "../../util.js";
import {picksOf} from "../option-picks.js";
import {traitOptions} from "../species.js";

/** The options that a trait gives for good at a level. Each one is a trait of its own, with the values in its text. */
export function chooseTraitOptions (trait, source, origin, {rules, decisions, features, values}) {
	const taken = new Set();
	for (const {level, options} of traitOptions(trait)) {
		if (rules.level < level) continue;
		const left = new Map(options.map(o => [slug(o.name), o]).filter(([value]) => !taken.has(value)));
		const picked = decisions.choose({
			id: `species:option:${slug(trait.name)}:${level}`,
			type: "pick",
			count: 1,
			params: {count: 1, name: trait.name, level},
			labelKey: level > 1 ? "choice.featureOptionLevel" : "choice.featureOption",
			origin: {...origin, feature: trait.name},
			options: [...left].map(([value, o]) => ({value, label: o.name, source, summary: summarizeEntries(o.entries, 200)})),
		});
		for (const value of picked) {
			taken.add(value);
			const option = {...left.get(value), source};
			features.add(option, origin, {speciesTrait: true, traitOption: true});
			values.addFromText(option);
		}
	}
}

/** The player can give up some speed for one more trait. Returns how many traits the character has. */
function chooseCount ({count, fewer}, size, origin, {decisions, values}) {
	if (!fewer || (fewer.small && size !== "S")) return count;
	const walk = Number(values.speed.walk) || 30;
	const optionOf = (value, speed, n) => ({value, label: `${speed} ft.`, labelKey: "choice.slower.option", params: {speed, n}});
	const slower = walk - fewer.feet;
	const picked = decisions.choose({
		id: "species:slower", type: "alt", labelKey: "choice.slower", origin, optional: true, fallback: 0,
		options: [optionOf(0, walk, count), optionOf(1, slower, count + 1)],
	});
	if (picked !== 1) return count;
	values.setWalk(slower);
	return count + 1;
}

/**
 * Opens the Pool of a species that the player builds from a list of traits, and adds the traits. The usual ones are only
 * a suggestion. `traits` comes from `speciesTraits`, and `options` is the collector OptionalFeatures.
 */
export function addTraitPool ({name, size, traits}, origin, {decisions, values, options}) {
	const limit = chooseCount(traits, size, origin, {decisions, values});
	const id = "species:traits";
	const offered = options.traitOptions(traits.types, decisions.storedPool(id));
	const value = decisions.poolValue(id, offered, limit).slice(0, limit);
	const keys = new Set(offered.map(o => o.entity.key));
	const suggested = traits.suggested.filter(key => keys.has(key.split("*")[0]));
	const shown = {id, kind: "optionalfeature", labelKey: "pool.speciesTraits", params: {name}, origin, types: traits.types};
	decisions.pools.push({...shown, limit, options: offered, value, suggested});
	for (const pick of picksOf(offered, value)) options.addTrait(pick, `species:trait:${slug(pick.value)}`, origin);
}
