// Charges of items: the counters of the sheet, a new day, casting from an item and the way through the treasury.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {dayRolls, itemCharges, rechargeAmount} from "../../shared/engine/counters.js";
import {restState} from "../../shared/engine/rest.js";
import {applyCast, castChoices, defaultChoice} from "../../shared/engine/casting.js";
import {spellBoxes} from "../../shared/engine/spell-list.js";
import {creditItem, takeEntry, takeFromCharacter} from "../../shared/treasury.js";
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
	// The player marks what the own item does not have.
	assert.deepEqual(itemCharges({}, {charges: "{@dice 1d6 + 1}"}), {max: 7, recharge: "none", amount: null});
	assert.equal(itemCharges({}, {charges: "3"}).max, 3);
	assert.equal(itemCharges({}, {charges: "many"}), null);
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
	assert.deepEqual(dayRolls(state, sheet.resources).map(r => r.id), ["item:wand"]);
	assert.deepEqual(restState(char, sheet, "long", {newDay: true, regained: {"item:wand": 4}}).resourcesUsed, {"item:wand": 2, "item:a": 1});
	// Never more than the maximum.
	assert.equal(restState(char, sheet, "long", {newDay: true, regained: {"item:wand": 99}}).resourcesUsed["item:wand"], 0);
});

/** The rows of the spell "Fireflies" (3 charges) on the Spells tab, and what a cast from the first row can spend. */
const fireflies = (inventory, resourcesUsed = {}) => {
	const char = hero(inventory, {...newState(), resourcesUsed});
	const result = evaluate(char, idx);
	const rows = spellBoxes(result, idx).boxes.flatMap(b => b.groups).flatMap(g => g.rows).filter(r => r.key === "fireflies|tst");
	const cast = castChoices({spell: idx.spells.get("fireflies|tst"), row: rows[0], sheet: result.sheet, state: char.state, ruleset: "2024"});
	return {...cast, rows, char, sheet: result.sheet};
};

test("a spell of an item spends the charges of that item", () => {
	assert.deepEqual(fireflies([wand()]).choices.map(c => [c.kind, c.name, c.count, c.level, c.left]), [["use", "Wand of Test Sparks", 3, 5, 7]]);
	const empty = fireflies([wand()], {"item:wand": 5});
	assert.deepEqual([empty.choices.map(c => c.kind), empty.spent], [["dice"], "Wand of Test Sparks"]);
});

test("a cantrip of an item for a charge spends it, and a spell for 0 charges is free", () => {
	const cast = (attachedSpells, key, resourcesUsed = {}) => {
		const items = new Map(idx.items);
		items.set("wand of test sparks|tst", {...idx.items.get("wand of test sparks|tst"), attachedSpells});
		const data = {...idx, items};
		const char = hero([wand()], {...newState(), resourcesUsed});
		const result = evaluate(char, data);
		const row = spellBoxes(result, data).boxes.flatMap(b => b.groups).flatMap(g => g.rows).find(r => r.key === key);
		return castChoices({spell: data.spells.get(key), row, sheet: result.sheet, state: char.state, ruleset: "2024"}).choices.map(c => [c.id, c.level]);
	};
	assert.deepEqual(cast({charges: {1: ["spark|tst"]}}, "spark|tst"), [["use:item:wand", 0]]);
	assert.deepEqual(cast({charges: {1: ["spark|tst"]}}, "spark|tst", {"item:wand": 7}), [["dice", 0]]);
	assert.deepEqual(cast({will: ["spark|tst"]}, "spark|tst"), [["free", 0]]);
	assert.deepEqual(cast({charges: {0: ["bolt|tst"]}}, "bolt|tst", {"item:wand": 7}), [["free", 1]], "also when the item is empty");
});

test("two equal items share one spell row, and each of them can pay", () => {
	const pair = [wand({id: "a"}), wand({id: "b"})];
	const full = fireflies(pair);
	assert.equal(full.rows.length, 1);
	assert.deepEqual(full.choices.map(c => [c.id, c.name, c.left]), [["use:item:a", "Wand of Test Sparks (1)", 7], ["use:item:b", "Wand of Test Sparks (2)", 7]]);
	assert.deepEqual(full.choices.map(c => c.name), full.sheet.resources.filter(r => r.origin?.type === "item").map(r => r.name), "the names of the resources box");
	applyCast(full.char.state, full.choices[1], {key: "fireflies|tst"});
	assert.deepEqual(full.char.state.resourcesUsed, {"item:b": 3});

	// With an empty first wand, the second one pays.
	const second = fireflies(pair, {"item:a": 7});
	assert.equal(defaultChoice(second.choices).id, "use:item:b");
	// With both empty, the dialog names the item without a number.
	const none = fireflies(pair, {"item:a": 7, "item:b": 5});
	assert.deepEqual([none.choices.map(c => c.kind), none.spent], [["dice"], "Wand of Test Sparks"]);

	// A wand that is not equipped gives no spell, so it does not pay.
	assert.deepEqual(fireflies([wand({id: "a", equipped: false}), wand({id: "b"})]).choices.map(c => c.id), ["use:item:b"]);
	// The rows of the action list count the charges of both.
	assert.deepEqual([...full.sheet.actions.rows, ...full.sheet.actions.more].find(r => r.spell?.key === "fireflies|tst").uses, ["item:a", "item:b"]);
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

test("a split of a stack in the treasury does not copy the spent charges", () => {
	const char = hero([wand({qty: 2})], {...newState(), resourcesUsed: {"item:wand": 5}});
	const {entry} = takeFromCharacter(char, {entryId: "wand", qty: 2}, {makeId: () => "t", nameOf: () => "Wand"});
	assert.equal(entry.used, 5);
	const claim = (items, qty, id) => {
		const {items: rest, taken} = takeEntry(items, {itemId: "t", qty});
		return {rest, used: creditItem(hero([]), taken, qty, id).state.resourcesUsed[`item:${id}`] || 0};
	};
	const first = claim([entry], 1, "a");
	const second = claim(first.rest, 1, "b");
	assert.deepEqual([first.used, second.used, second.rest], [0, 5, []], "together 5, as before");
	assert.equal(claim([entry], 2, "c").used, 5, "the whole stack keeps all of them");
});
