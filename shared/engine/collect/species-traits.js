// The traits of a species that the player builds from a Pool of traits.
import {slug} from "../../util.js";
import {picksOf} from "../option-picks.js";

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
