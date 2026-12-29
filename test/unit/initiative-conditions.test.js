import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {buildCompendium} from "../../server/data/compendium.js";
import {DataLoader} from "../../server/data/loader.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {conditionChoices, conditionsFor} from "../../shared/engine/conditions.js";
import {mergeInitiative, toggleCondition} from "../../shared/initiative.js";

const index = condition => createIndex({condition, sources: [{id: "PHB"}, {id: "XPHB"}, {id: "TST"}, {id: "HB", homebrew: {brewId: "b"}}]});
const c = (id, extra = {}) => ({id, kind: "npc", name: id, init: null, initBonus: 0, conditions: [], ...extra});
const list = (...combatants) => ({round: 1, turn: 0, started: true, version: 1, combatants});
const marks = init => init.combatants.map(x => `${x.id}:${x.conditions.join(",")}`).join(" ");

test("the list has the conditions of the rules version and those of the homebrew", () => {
	const condition = [
		{name: "Wobbly", source: "PHB"}, {name: "Wobbly", source: "XPHB"}, {name: "Other book", source: "TST"},
		{name: "Dizzy", source: "HB"}, {name: "Newer", source: "HB", edition: "one"}, {name: "Older", source: "HB", edition: "classic"},
	];
	const show = (ruleset, policy) => conditionsFor(index(condition), {ruleset, policy}).map(x => `${x.name}|${x.source}`);
	assert.deepEqual(show("2014"), ["Dizzy|HB", "Older|HB", "Wobbly|PHB"]);
	assert.deepEqual(show("2024"), ["Dizzy|HB", "Newer|HB", "Wobbly|XPHB"]);
	// A homebrew that the character or the party does not allow gives nothing. The books of the rules always count.
	assert.deepEqual(show("2024", {mode: "blacklist", list: ["hb"]}), ["Wobbly|XPHB"]);
	assert.deepEqual(show("2024", {mode: "whitelist", list: ["TST"]}), ["Wobbly|XPHB"]);
	assert.deepEqual(show("2024", {mode: "whitelist", list: ["HB"]}), ["Dizzy|HB", "Newer|HB", "Wobbly|XPHB"]);
});

test("a stored condition that the list does not have is there once, so that the user can remove it", () => {
	const idx = index([{name: "Wobbly", source: "PHB"}, {name: "Wobbly", source: "XPHB"}, {name: "Dizzy", source: "HB"}]);
	const keys = (value, policy) => conditionChoices(idx, {ruleset: "2024", policy, value}).map(x => `${x.name}:${x.key}`);
	assert.deepEqual(keys([]), ["Dizzy:dizzy|hb", "Wobbly:wobbly|xphb"]);
	assert.deepEqual(keys(["gone away|old", "dizzy|hb"], {mode: "blacklist", list: ["HB"]}), ["Dizzy:dizzy|hb", "Gone Away:gone away|old", "Wobbly:wobbly|xphb"]);
	assert.deepEqual(keys(["wobbly|phb"]), ["Dizzy:dizzy|hb", "Wobbly:wobbly|phb"], "the character had the other rules before");
});

test("a condition goes on and off again", () => {
	const on = toggleCondition(list(c("a"), c("b", {conditions: undefined})), "b", "dizzy|hb");
	assert.deepEqual(on.combatants.map(x => x.conditions), [[], ["dizzy|hb"]]);
	assert.equal(marks(toggleCondition(on, "b", "dizzy|hb")), "a: b:");
});

test("two tabs of the DM change different monsters at the same time", () => {
	const base = list(c("a", {conditions: ["wobbly|hb"]}), c("b"));
	const theirs = {...toggleCondition(base, "b", "dizzy|hb"), version: 2};
	assert.equal(marks(mergeInitiative(base, toggleCondition(base, "a", "wobbly|hb"), theirs)), "a: b:dizzy|hb");
});

test("homebrew that has only conditions is in the list of the sources, so its conditions are offered", async () => {
	const {dir} = await fixtureIndex();
	const data = {_meta: {sources: [{json: "HBDizzy", full: "Book of Dizzy"}], edition: "one"}, condition: [{name: "Moss Dizzy", source: "HBDizzy", entries: ["A test."]}]};
	const {json} = await buildCompendium(new DataLoader({dir}), [{id: "b", name: "Brew", data}], () => {});
	const idx = createIndex(JSON.parse(json));
	const names = policy => conditionsFor(idx, {ruleset: "2024", policy}).map(c => c.name);
	assert.ok(names(null).includes("Moss Dizzy"));
	assert.ok(!names({mode: "blacklist", list: ["HBDizzy"]}).includes("Moss Dizzy"));
});
