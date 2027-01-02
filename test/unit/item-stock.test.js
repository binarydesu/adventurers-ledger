// What an item holds and the player uses up, with a counter on the sheet. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {itemUses} from "../../shared/engine/item-uses.js";
import {castChoices} from "../../shared/engine/casting.js";
import {stockOf} from "../../shared/engine/item-stock.js";
import {runKeeper} from "../helpers/keeper.mjs";

test("a text says how much an item holds", () => {
	for (const [text, stock] of [
		["The kit has ten uses.", {count: 10}],
		["This jar, 3 inches high, contains {@dice 1d4 + 1} doses of a mixture.", {count: 5, unit: "doses"}],
		["When found, the bag contains 2d6 + 8 pinches of salt.", {count: 20, unit: "pinches"}],
		["It comes in a small vial containing 20 uses.", {count: 20}],
		["The sweet fully dissolves after 30 uses.", {count: 30}],
		["An oak key begins existence with {@dice 1d4 + 1} charges and cannot regain charges.", {count: 5, unit: "charges"}],
		["However, an oakleaf is a magical plant that grows near water and has 5 leaves.", {count: 5, unit: "leaves"}],
		["Oak plants are found in the wild with {@dice 1d4} matured leaves.", {count: 4, unit: "leaves"}],
		["A full deck has 34 cards.", null],
		["The orb is destroyed after one use.", null],
		["The case holds up to 10 sheets of paper.", null],
		["The staff has 3 charges. It regains 1d3 expended charges daily at dawn.", null],
	]) assert.deepEqual(stockOf([text]), stock, text);
});

test("a limit of the item counts before its stock, and so do the charges of the data", () => {
	assert.deepEqual(itemUses(["The kit has ten uses."]), [{part: null, recharge: "none", count: 10}]);
	assert.deepEqual(itemUses(["The kit has ten uses."], new Set(), {hasCharges: true}), []);
	const [limit] = itemUses(["The band has ten beads. Once you use this property, you can't use it again until the next dawn."]);
	assert.equal(limit.recharge, "day");
});

test("a spell of an item spends what the item holds", () => {
	const beads = {id: "item:a:x", name: "Oak Beads (beads)", max: 9, recharge: "none", origin: {type: "item", name: "Oak Beads", entryId: "a"}};
	const castWith = (resources, resourcesUsed = {}) => castChoices({
		spell: {name: "Oak Fire", level: 3}, row: {usage: [{id: "uses", count: 9}], from: {type: "item", name: "Oak Beads"}},
		sheet: {resources, spellcasting: {}}, state: {resourcesUsed}, ruleset: "2024",
	}).choices.map(({kind, resourceId}) => [kind, resourceId]);
	assert.deepEqual(castWith([beads]), [["use", "item:a:x"]]);
	assert.deepEqual(castWith([{...beads, origin: {...beads.origin, name: "Other Beads"}}]), [["dice", undefined]]);
});

for (const ruleset of ["2014", "2024"]) {
	test(`${ruleset}: the sheet counts the stock and charges that are dice`, () => {
		const items = [{name: "Salve", entries: ["This jar contains 1d4 + 1 doses."]}, {name: "Charm", charges: "{@dice 1d4}", entries: ["A charm."]}];
		const found = runKeeper({ruleset, items}).sheet.resources.map(({name, max, recharge}) => [name, max, recharge]);
		assert.deepEqual(found.sort(), [["Charm", 4, "none"], ["Salve (doses)", 5, "none"]]);
	});
}

test("charges that only the text has, also of several things in one item", () => {
	const DAWN = {part: null, count: 3, recharge: "day"};
	assert.deepEqual(itemUses(["The banner has 3 charges and regains 1d3 expended charges daily at dawn."]), [{...DAWN, amount: "1d3"}]);
	assert.deepEqual(itemUses(["The vial has 3 charges and can store thoughts. It regains all its charges daily at dusk."]), [DAWN]);
	assert.deepEqual(itemUses(["The banner has 3 charges and regains 1d3 expended charges daily at dawn."], new Set(), {hasCharges: true}), []);
	// Another limit next to the charges does not take them away.
	assert.deepEqual(itemUses([
		"The cube has 3 charges and regains all expended charges daily at dawn. Once this property has been used, it can't be used again until the next dusk.",
	]), [DAWN]);
	assert.deepEqual(itemUses(["The two rings each contain 2 charges and regain all expended charges when you finish a Long Rest."]), [
		{part: "ring 1", count: 2, recharge: "long"}, {part: "ring 2", count: 2, recharge: "long"},
	]);
});
