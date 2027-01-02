// The amounts of a spell without dice. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {spellAmounts} from "../../shared/engine/spell-amounts.js";

const amounts = (texts, {higher = [], level = 1, slotLevel = level, abilityMod = 3} = {}) => (
	spellAmounts({texts: [texts].flat(), higher, level}, {slotLevel, abilityMod}).map(({kind, expression, type}) => [kind, expression, type])
);

test("a fixed number of hit points and damage is an amount of the spell", () => {
	assert.deepEqual(amounts("You gain 5 temporary hit points for the duration."), [["temporary", "5", null]]);
	assert.deepEqual(amounts("The target regains 70 hit points."), [["heal", "70", null]]);
	assert.deepEqual(amounts("The creature takes 20 radiant damage."), [["damage", "20", "radiant"]]);
	assert.deepEqual(amounts("You gain a +2 bonus to AC and 10 temporary hit points."), [["temporary", "10", null]]);
});

test("a higher slot adds to the amount of its own kind, in the words of both rules versions", () => {
	const text = "You gain 5 temporary hit points.";
	for (const higher of [
		"When you cast this spell using a spell slot of 2nd level or higher, you gain 5 additional temporary hit points for each slot level above 1st.",
		"The temporary hit points increase by 5 for each spell slot level above 1.",
	]) {
		assert.deepEqual(amounts(text, {higher: [higher]}), [["temporary", "5", null]]);
		assert.deepEqual(amounts(text, {higher: [higher], slotLevel: 3}), [["temporary", "15", null]]);
	}
	assert.deepEqual(amounts("The target regains 30 hit points.", {higher: ["The damage increases by 10 for each slot level above 1st."], slotLevel: 3}), [["heal", "30", null]]);
});

test("the spellcasting ability modifier is the number of the caster", () => {
	const text = "The creature gains temporary hit points equal to your spellcasting ability modifier at the start of each of its turns.";
	assert.deepEqual(amounts(text), [["temporary", "3", null]]);
	assert.deepEqual(amounts(text, {abilityMod: null}), []);
	assert.deepEqual(amounts(text, {abilityMod: -1}), []);
});

test("a limit and the single hit point of a fallen ally are no amounts", () => {
	for (const text of ["The spell ends when it has dealt a total of 60 damage.", "The target drops to 1 hit point.", "The creature regains 1 hit point.", "You must take 20 damage."]) {
		assert.deepEqual(amounts(text), [], text);
	}
});
