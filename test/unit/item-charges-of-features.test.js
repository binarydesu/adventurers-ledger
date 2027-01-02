// The charges of an item that a feature makes. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {itemCharges} from "../../shared/engine/uses/item-charges.js";
import {runKeeper} from "../helpers/keeper.mjs";

const SHIELD = ["A creature gains a +1 bonus to AC with this oak shield.", "The shield has 4 charges. The holder can expend 1 charge to bark.",
	"The shield regains {@dice 1d4} expended charges daily at dawn."];

test("the made item has its charges, and both sentences are about it", () => {
	assert.deepEqual(itemCharges(SHIELD), {count: 4, recharge: "day", amount: "1d4"});
	assert.deepEqual(itemCharges(["This rod has 3 charges.", "This rod regains all expended charges daily at dawn."]), {count: 3, recharge: "day"});
	assert.equal(itemCharges(["The shield has 4 charges.", "The wand regains 1d4 expended charges daily at dawn."]), null);
	assert.equal(itemCharges(["The shield has 4 charges."]), null);
});

test("the sheet counts them", () => {
	for (const ruleset of ["2014", "2024"]) {
		const {resources} = runKeeper({ruleset, features: [{name: "Oak Shield", entries: SHIELD}]}).sheet;
		assert.deepEqual(resources.map(({name, max, recharge, amount}) => [name, max, recharge, amount]), [["Oak Shield", 4, "day", "1d4"]]);
	}
});
