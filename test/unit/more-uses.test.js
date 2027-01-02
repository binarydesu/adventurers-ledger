// More uses of another feature, and the larger dice and values that a later feature gives to an earlier one. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";

const COUNTED = {name: "Oak Wind", entries: ["You can use this feature twice. You regain all expended uses when you finish a Long Rest."]};
const usesOf = about => runKeeper(about).sheet.resources.filter(({name}) => name === "Oak Wind").map(({max, recharge}) => [max, recharge]);

for (const ruleset of ["2014", "2024"]) {
	test(`${ruleset}: a feature adds uses to another one`, () => {
		const withText = text => usesOf({ruleset, features: [COUNTED, {name: "Strong Wind", entries: [text]}]});
		assert.deepEqual(withText("You are calm."), [[2, "long"]]);
		assert.deepEqual(withText("You gain an additional use of your Oak Wind feature."), [[3, "long"]]);
		assert.deepEqual(withText("You can use your Oak Wind two additional times."), [[4, "long"]]);
		const sooner = "You gain one additional use of your Oak Wind. You regain 1 expended use when you finish a Short Rest, and all expended uses when you finish a Long Rest.";
		assert.deepEqual(withText(sooner), [[3, "short1"]]);
	});

	test(`${ruleset}: a feature does not add to itself, and not to a name that it only has in common`, () => {
		const own = {name: "Oak Wind", entries: [...COUNTED.entries, "At 10th level, you gain an additional use of this feature."]};
		assert.deepEqual(usesOf({ruleset, features: [own]})[0][0], 2);
		assert.deepEqual(usesOf({ruleset, features: [COUNTED, "You gain an additional use of your Oak feature."]}), [[2, "long"]]);
	});

	test(`${ruleset}: a worn item adds uses, and one in the bag does not`, () => {
		const items = [{name: "Wind Band", wondrous: true, entries: ["While wearing this band, you gain an additional use of your Oak Wind."]}];
		assert.deepEqual(usesOf({ruleset, features: [COUNTED], items}), [[3, "long"]]);
		const inventory = [{id: "i0", ref: "wind band|hb", qty: 1, equipped: false}];
		assert.deepEqual(usesOf({ruleset, features: [COUNTED], items, char: {inventory}}), [[2, "long"]]);
	});

	test(`${ruleset}: a later part of a feature raises the dice and the speed of the first one`, () => {
		const strike = {name: "Oak Strike", entries: ["Once per turn when you hit a creature with a weapon attack, it takes an extra 1d8 fire damage."]};
		const later = {name: "Oak Strike (14th Level)", level: 14, entries: ["When you reach 14th level, the extra damage increases to 2d8."]};
		const diceAt = level => runKeeper({ruleset, level, features: [strike, later]}).sheet.hitDamage.map(({name, rolls}) => [name, rolls[0].value]);
		assert.deepEqual(diceAt(13), [["Oak Strike", "1d8"]]);
		assert.deepEqual(diceAt(14), [["Oak Strike", "2d8"]]);

		const swift = [{name: "Swift", entries: ["Your speed increases by 5 feet."]},
			{name: "Swift improvement", level: 6, entries: ["The speed bonus increases to 10 feet when you reach 6th level in this calling."]}];
		const speedAt = level => runKeeper({ruleset, level, features: swift}).sheet.speed.walk;
		assert.deepEqual([5, 6, 5].map(speedAt), [35, 40, 35]);
	});
}
