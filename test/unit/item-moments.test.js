// A field of the data says that an item gives a defense, and the text can bind it to a moment. All items are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";

for (const ruleset of ["2014", "2024"]) {
	const defenses = item => {
		const {resist, immune, conditionImmune} = runKeeper({ruleset, items: [item]}).sheet;
		return {resist, immune, conditionImmune};
	};

	test(`a defense for a moment is not one that always counts (${ruleset})`, () => {
		assert.deepEqual(defenses({immune: ["fire"], entries: ["As an action, you can become immune to fire damage for 10 minutes."]}).immune, []);
		assert.deepEqual(defenses({resist: ["cold"], entries: ["When you drink this potion, you have resistance to cold damage for 1 hour."]}).resist, []);
		assert.deepEqual(defenses({conditionImmune: ["charmed"], entries: ["For 1 minute, you can't be charmed."]}).conditionImmune, []);
	});

	test(`a defense that also counts at other times stays (${ruleset})`, () => {
		assert.deepEqual(defenses({resist: ["cold"], entries: ["While wearing this cloak, you have resistance to cold damage."]}).resist, ["cold"]);
		assert.deepEqual(defenses({resist: ["cold"], entries: [
			"You have resistance to cold damage while you wear this cloak.", "As an action, you can give an ally resistance to cold damage for 1 minute.",
		]}).resist, ["cold"]);
		assert.deepEqual(defenses({immune: ["poison"], entries: ["Test."]}).immune, ["poison"]);
	});
}
