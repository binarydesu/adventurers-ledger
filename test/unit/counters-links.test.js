// How spells and features find their counters: the engine names the counter of a free spell, and one search knows the names.
import {before, test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {countersNamed, freeUseCounters} from "../../shared/engine/counters.js";
import {castChoices} from "../../shared/engine/casting.js";
import {rowResources} from "../../shared/engine/actions.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {spellBoxes} from "../../shared/engine/spell-list.js";
import {newCharacter, newState} from "../../shared/character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const spell = {name: "Bolt", level: 1};
const cast = (row, resources) => castChoices({spell, row: {key: "bolt|tst", from: {type: "feat", name: "Gift"}, usage: [], ...row}, sheet: {spellcasting: {slots: [], pact: null}, resources}, state: newState(), ruleset: "2024"}).choices.map(c => c.id);

test("a free use of a granted spell has the id of its counter, and the others have none", () => {
	const grant = (kind, uses) => ({key: "veil|tst", kind, uses});
	const [daily, points, will, known] = [grant("innate", {per: "daily", count: 1}), grant("innate", {per: "resource", count: 1}), grant("innate", {will: true}), grant("known")];
	assert.deepEqual([...freeUseCounters([daily, points, will, known])], [[daily, "res:spell:veil-tst"]]);
});

test("the sheet names the counter at the spell, and the row says how much a cast costs", () => {
	const races = new Map(idx.races);
	races.set("testling|tst", {...idx.races.get("testling|tst"), additionalSpells: [{innate: {_: {daily: {1: ["veil|tst"]}, will: ["quick word|tst"]}}}]});
	const data = {...idx, races};
	const result = evaluate({...newCharacter({ruleset: "2024"}), species: {key: "testling|tst"}, levels: [{class: "fighter|tst", hp: null}]}, data);
	const row = key => spellBoxes(result, data).other.groups.flatMap(g => g.rows).find(r => r.key === key);
	assert.deepEqual(row("veil|tst").freeUses, [{id: "res:spell:veil-tst", count: 1}]);
	assert.deepEqual(row("quick word|tst").freeUses, []);
	assert.equal(result.sheet.resources.some(r => r.id === "res:spell:veil-tst"), true);
});

test("a cast and an action read the counter of a free use from the row", () => {
	const resources = [{id: "one", name: "Other", max: 1}, {id: "two", name: "Bolt", max: 1}];
	const row = {usage: [{id: "longRest", count: 1}], freeUses: [{id: "two", count: 1}]};
	assert.deepEqual(cast(row, resources), ["use:two"]);
	assert.deepEqual(rowResources({spell: {key: "bolt|tst", row}}, resources), ["two"]);
});

test("a free use without a counter offers the dice only", () => {
	const row = {usage: [{id: "longRest", count: 1}], freeUses: [{id: "gone", count: 1}]};
	assert.deepEqual([cast(row, []), cast({usage: row.usage}, [])], [["dice"], ["dice"]]);
	assert.deepEqual(rowResources({spell: {key: "bolt|tst", row}}, []), []);
});

test("one search finds the counter that a name means", () => {
	const counter = (id, name, origin = {type: "class", name: "Brute"}) => ({id, name, origin});
	const counters = [
		counter("grim", "Grim Rage"), counter("rages", "Rages"), counter("ki", "Ki Points"), counter("lay", "Lay on Hands (pool)"),
		counter("dice", "Superiority Dice", {type: "class", name: "Combat Test"}), counter("item:x", "Rage", {type: "item", name: "Rage"}), counter("custom:o", "Luck", {type: "custom"}),
	];
	const ids = (name, options) => countersNamed(counters, name, options).map(c => c.id);
	assert.deepEqual([ids("Rage"), ids("rages"), ids("Lay on Hands"), ids("Combat Test"), ids("Luck")], [["rages"], ["rages"], ["lay"], ["dice"], ["custom:o"]]);
	assert.deepEqual([ids("Ki"), ids(""), ids(null, {part: true}), ids("", {part: true})], [[], [], [], []]);
	assert.deepEqual([ids("Ki", {part: true}), ids("Rage", {part: true})], [["ki"], ["rages"]], "a part of a name counts only when no name fits");
});

test("a spell that costs points takes them from the counter of that name", () => {
	const row = {usage: [{id: "resource", count: 2, resource: "Rage"}]};
	const resources = [{id: "grim", name: "Grim Rage", max: 3}, {id: "rages", name: "Rages", max: 3}];
	assert.deepEqual(cast(row, resources), ["use:rages"]);
	assert.deepEqual(cast({usage: [{id: "resource", count: 2, resource: "Ki"}]}, [{id: "none", name: "Ki Points", max: 0, unlimited: true}]), ["dice"]);
});
