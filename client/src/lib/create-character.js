// The character document that "Quick build" and "Random" start with.
import {newCharacter} from "@shared/character.js";
import {assignArray, STANDARD_ARRAY, classAbilityPriority} from "@shared/engine/randomize.js";
import {randomCharacter, randomStartingEquipment} from "@shared/engine/random-character.js";
import {fill} from "@shared/engine/decisions.js";
import {randomName} from "@shared/engine/generators.js";
import {classKey} from "@shared/engine/data-index.js";

/** All is picked by chance, except what `lock` fixes: {cls, species, bg}, each a key or "". */
export function randomBuild (idx, {ruleset, sourcePolicy, level, lock, rollScores, name}) {
	const data = randomCharacter(idx, {
		ruleset, sourcePolicy, level,
		classKey: lock.cls || undefined,
		speciesKey: lock.species || undefined,
		backgroundKey: lock.bg || undefined,
		method: rollScores ? "roll" : "standard",
	});
	if (name) data.name = name;
	return data;
}

/**
 * The user picks class, species and background, the rest is filled with sensible defaults. Returns null while one of
 * the three is missing.
 */
export function quickBuild (idx, {ruleset, sourcePolicy, level, lock, name}) {
	const cls = idx.classes.get(lock.cls);
	if (!cls || !lock.species || !lock.bg) return null;
	let data = newCharacter({ruleset, sourcePolicy});
	data.species = {key: lock.species};
	data.background = {key: lock.bg};
	data.levels = Array.from({length: level}, () => ({class: classKey(cls), hp: null}));
	data.abilities = {method: "standard", base: assignArray(STANDARD_ARRAY, classAbilityPriority(cls))};
	data = fill(data, idx, {sourcePolicy, prefersCore: true}).char;
	data = randomStartingEquipment(data, idx, {sourcePolicy});
	data.name = name || randomName(idx, {species: idx.races.get(lock.species)?.name}) || "New character";
	return data;
}
