// The hit points of a character when its maximum grows at a new level: the damage stays the same.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {withSameDamage} from "../../shared/engine/damage.js";
import {newCharacter, newState} from "../../shared/character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});
const hero = (ruleset, levels, con, current) => ({
	...newCharacter({ruleset, name: "Pia"}), abilities: {method: "manual", base: {str: 10, dex: 10, con, int: 10, wis: 10, cha: 10}},
	levels: Array.from({length: levels}, () => ({class: "fighter|tst", hp: null})), state: {...newState(), hp: {current, temp: 3}},
});
const maximum = char => evaluate(char, idx).sheet.hp.max;
/** The hit points and the maximum of a hurt character after one level more. */
function afterLevel (ruleset, current, con = 14) {
	const [old, next] = [1, 2].map(level => hero(ruleset, level, con, current));
	return [withSameDamage(next, maximum(old), maximum(next)).state.hp, maximum(next)];
}

test("a new level raises the hit points as much as the maximum, in both rules", () => {
	for (const ruleset of ["2014", "2024"]) {
		// A fighter with Constitution 14: 12 at level 1, and 8 more at level 2.
		assert.deepEqual(afterLevel(ruleset, 12), [{current: 20, temp: 3}, 20], ruleset);
		assert.deepEqual(afterLevel(ruleset, 5), [{current: 13, temp: 3}, 20], ruleset);
	}
});

test("a full character stays full, and a dying one stays at 0", () => {
	assert.equal(afterLevel("2024", null)[0].current, null);
	assert.equal(afterLevel("2024", 0)[0].current, 0);
});

test("a smaller maximum takes the hit points along, and never kills", () => {
	const char = hero("2024", 2, 14, 4);
	assert.equal(withSameDamage(char, 20, 18).state.hp.current, 2);
	assert.equal(withSameDamage(char, 20, 10).state.hp.current, 1);
	assert.equal(withSameDamage(hero("2024", 2, 14, 20), 20, 18).state.hp.current, 18);
});
