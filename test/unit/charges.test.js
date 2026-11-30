// Charges of items: the counters of the sheet, a new day, casting from an item and the way through the treasury.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {itemCharges, rechargeAmount} from "../../shared/engine/charges.js";
import {dayRolls, restState} from "../../shared/engine/rest.js";
import {castChoices} from "../../shared/engine/casting.js";
import {creditItem, takeFromCharacter} from "../../shared/treasury.js";
import {newCharacter, newState, validateCharacter} from "../../shared/character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const wand = (extra = {}) => ({id: "wand", ref: "wand of test sparks|tst", qty: 1, equipped: true, attuned: true, ...extra});
const lamp = (id, extra = {}) => ({id, ref: "lamp of test light|tst", qty: 1, equipped: false, attuned: false, ...extra});
const hero = (inventory, state = newState()) => ({
	...newCharacter({ruleset: "2024", name: "Charged"}), levels: [{class: "wizard|tst", hp: null}],
	abilities: {method: "manual", base: {str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10}}, inventory, state,
});
const resources = char => evaluate(char, idx).sheet.resources.filter(r => r.origin?.type === "item");

test("the data fields become charges, and an item that needs attunement has them only while attuned", () => {
	assert.deepEqual(itemCharges({attuned: true}, {charges: 7, reqAttune: true, recharge: "dawn", rechargeAmount: "{@dice 1d6 + 1}"}), {max: 7, recharge: "day", amount: "1d6+1"});
	assert.equal(itemCharges({attuned: false}, {charges: 7, reqAttune: true}), null);
	assert.deepEqual(itemCharges({}, {charges: 3, recharge: "restShort", rechargeAmount: 1}), {max: 3, recharge: "short", amount: null});
	assert.deepEqual(itemCharges({}, {charges: 3, recharge: "special"}), {max: 3, recharge: "none", amount: null});
	assert.equal(itemCharges({}, {charges: "{@dice 1d6}"}), null);
	assert.equal(itemCharges({qty: 0}, {charges: 3}), null);
	assert.deepEqual(["5", 2, null, "all of them", "{@dice 1d3}"].map(rechargeAmount), ["5", "2", null, null, "1d3"]);
});

test("each charged item is a resource of its own, also in a bag", () => {
	const list = resources(hero([wand(), lamp("a"), lamp("b", {container: "pack"}), {id: "pack", ref: "test backpack|tst", qty: 1}]));
	assert.deepEqual(list.map(r => [r.id, r.name, r.max, r.recharge, r.amount]), [
		["item:wand", "Wand of Test Sparks", 7, "day", "1d4+1"],
		["item:a", "Lamp of Test Light (1)", 5, "day", "2"],
		["item:b", "Lamp of Test Light (2)", 5, "day", "2"],
	]);
	assert.deepEqual(resources(hero([wand({attuned: false})])), []);
	assert.equal(evaluate(hero([wand()]), idx).sheet.inventory[0].chargeId, "item:wand");
});

test("a short rest leaves the charges, and a new day gives back the rolled or the fixed number", () => {
	const state = {...newState(), resourcesUsed: {"item:wand": 6, "item:a": 3}};
	const char = hero([wand(), lamp("a")], state);
	const sheet = evaluate(char, idx).sheet;
	assert.deepEqual(restState(char, sheet, "short").resourcesUsed, state.resourcesUsed);
	assert.deepEqual(restState(char, sheet, "long").resourcesUsed, state.resourcesUsed, "no new day, no charges");
	assert.deepEqual(dayRolls(state, sheet).map(r => r.id), ["item:wand"]);
	assert.deepEqual(restState(char, sheet, "long", {newDay: true, regained: {"item:wand": 4}}).resourcesUsed, {"item:wand": 2, "item:a": 1});
	// Never more than the maximum.
	assert.equal(restState(char, sheet, "long", {newDay: true, regained: {"item:wand": 99}}).resourcesUsed["item:wand"], 0);
});

test("a spell of an item spends the charges of that item", () => {
	const char = hero([wand()]);
	const sheet = evaluate(char, idx).sheet;
	const row = {key: "fireflies|tst", from: {type: "item", name: "Wand of Test Sparks"}, usage: [{id: "charge", count: 3}], castLevel: 5};
	const spell = idx.spells.get("fireflies|tst");
	const result = castChoices({spell, row, sheet, state: newState(), ruleset: "2024"});
	assert.deepEqual(result.choices.map(c => [c.kind, c.count, c.level, c.left]), [["use", 3, 5, 7]]);
	const empty = castChoices({spell, row, sheet, state: {...newState(), resourcesUsed: {"item:wand": 5}}, ruleset: "2024"});
	assert.deepEqual([empty.choices.map(c => c.kind), empty.spent], [["dice"], "Wand of Test Sparks"]);
});

test("the spent charges go into the treasury and come back with the item", () => {
	const char = hero([wand({equipped: false}), lamp("stack", {qty: 2})], {...newState(), resourcesUsed: {"item:wand": 4, "item:stack": 1}});
	let n = 0;
	const makeId = () => `t${++n}`;
	const given = takeFromCharacter(char, {entryId: "wand", qty: 1}, {makeId, nameOf: () => "Wand"});
	assert.equal(given.entry.used, 4);
	assert.deepEqual(given.char.state.resourcesUsed, {"item:stack": 1});
	// One of a stack goes fresh: the counter stays with the stack.
	const one = takeFromCharacter(char, {entryId: "stack", qty: 1}, {makeId, nameOf: () => "Lamp"});
	assert.equal(one.entry.used, undefined);
	assert.equal(one.char.state.resourcesUsed["item:stack"], 1);
	// A fresh lamp does not join the stack that has spent charges.
	const joined = creditItem(one.char, one.entry, 1, "fresh");
	assert.deepEqual(joined.inventory.map(e => [e.id, e.qty]), [["wand", 1], ["stack", 1], ["fresh", 1]]);
	const back = creditItem(given.char, given.entry, 1, "again");
	assert.equal(back.state.resourcesUsed["item:again"], 4);
	assert.doesNotThrow(() => validateCharacter(back));
});
