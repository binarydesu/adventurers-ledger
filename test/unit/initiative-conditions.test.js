import {test} from "node:test";
import assert from "node:assert/strict";
import {createIndex} from "../../shared/engine/data-index.js";
import {conditionsFor} from "../../shared/engine/conditions.js";
import {mergeInitiative, toggleCondition} from "../../shared/initiative.js";

const c = (id, extra = {}) => ({id, kind: "npc", name: id, init: null, initBonus: 0, conditions: [], ...extra});
const list = (...combatants) => ({round: 1, turn: 0, started: true, version: 1, combatants});
const marks = init => init.combatants.map(x => `${x.id}:${x.conditions.join(",")}`).join(" ");

test("the list has the conditions of the rules version and those of the homebrew", () => {
	const condition = [
		{name: "Wobbly", source: "PHB"}, {name: "Wobbly", source: "XPHB"}, {name: "Other book", source: "TST"},
		{name: "Dizzy", source: "HB"}, {name: "Newer", source: "HB", edition: "one"}, {name: "Older", source: "HB", edition: "classic"},
	];
	const idx = createIndex({condition, sources: [{id: "PHB"}, {id: "XPHB"}, {id: "TST"}, {id: "HB", homebrew: {brewId: "b"}}]});
	const show = ruleset => conditionsFor(idx, ruleset).map(x => `${x.name}|${x.source}`);
	assert.deepEqual(show("2014"), ["Dizzy|HB", "Older|HB", "Wobbly|PHB"]);
	assert.deepEqual(show("2024"), ["Dizzy|HB", "Newer|HB", "Wobbly|XPHB"]);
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
