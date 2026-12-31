// What a state costs, such as one use of Rage: switching it on spends the use, and the player can take it back. All texts are made up.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper as run} from "../helpers/keeper.mjs";
import {restState} from "../../shared/engine/rest.js";
import {pickState, takeBack} from "../../shared/engine/state-cost.js";
import {newState, validateState} from "../../shared/character.js";

const RULESETS = ["2014", "2024"];
const named = (name, ...entries) => ({name, entries});
const FROST = named("Frost Skin", "As a bonus action, you gain resistance to cold damage for 1 minute.",
	"You can use this feature twice, and you regain all expended uses when you finish a long rest.");
const POOL = {classTableGroups: [{colLabels: ["Focus Points", "Rages"], rows: Array.from({length: 20}, () => [5, 3])}]};
const sheetOf = (features, more = {}) => run({features, ...more}).sheet;
const costs = (features, more) => (sheetOf(features, more).states || []).map(({name, cost}) => [name, (cost || []).map(({name: of, count}) => [of, count])]);

test("a state costs one use of its feature, in both rules", () => {
	for (const ruleset of RULESETS) assert.deepEqual(costs([FROST], {ruleset}), [["Frost Skin", [["Frost Skin", 1]]]]);
});

test("a rage costs one of the rages of the class table, and an unlimited rage costs nothing", () => {
	const rage = named("Rage", "While raging, you have resistance to slashing damage.");
	assert.deepEqual(costs([rage], {cls: POOL}), [["Rage", [["Rages", 1]]]]);
	const endless = {classTableGroups: [{colLabels: ["Rages"], rows: Array.from({length: 20}, () => ["Unlimited"])}]};
	assert.deepEqual(costs([rage], {cls: endless}), [["Rage", []]]);
});

test("a text can name what the state costs: points, or a use of another feature", () => {
	const of = text => costs([named("Shell", text)], {cls: POOL})[0]?.[1];
	assert.deepEqual(of("As an action, you can spend 4 focus points to gain resistance to cold damage for 1 minute."), [["Focus Points", 4]]);
	assert.deepEqual(of("As a bonus action, you can spend 1 ki point to gain resistance to cold damage for 1 minute."), [["Focus Points", 1]]);
	assert.deepEqual(of("You can expend three Focus Points to harden. For 1 minute, you have resistance to cold damage."), [["Focus Points", 3]]);
	assert.deepEqual(of("As a bonus action, you can spend 1 or more focus points. For 1 minute, you have resistance to cold damage."), [["Focus Points", 1]]);
	assert.deepEqual(of("As a bonus action, you can expend a use of your Rage feature. For 1 minute, you have resistance to cold damage."), [["Rages", 1]]);
	assert.deepEqual(of("You can use your Channel Divinity. For 1 minute, you have resistance to cold damage."), []);
});

test("points that only give a use back, or that pay for something else, are no cost", () => {
	const back = {...FROST, entries: [...FROST.entries.slice(0, 1), "Once you use this feature, you can't use it again until you finish a long rest unless you spend 3 focus points to restore your use of it."]};
	assert.deepEqual(costs([back], {cls: POOL}), [["Frost Skin", [["Frost Skin", 1]]]]);
	const other = named("Shell", "As a bonus action, you gain resistance to cold damage for 1 minute.", "While the shell lasts, you can spend 2 focus points to push a creature.");
	assert.deepEqual(costs([other], {cls: POOL}), [["Shell", []]]);
});

test("a feature with a limit of its own can cost points too", () => {
	const both = named("Shell", "As an action, you can spend 2 focus points to gain resistance to cold damage for 1 minute.", "Once you use this feature, you can't use it again until you finish a long rest.");
	assert.deepEqual(costs([both], {cls: POOL}), [["Shell", [["Shell", 1], ["Focus Points", 2]]]]);
});

test("what the player picks at a rest costs nothing", () => {
	const pick = named("Daily Skin", "When you finish a long rest, choose one damage type: cold or fire. You have resistance to that damage type until you finish your next long rest.");
	assert.ok(costs([pick]).every(([, cost]) => !cost.length));
});

test("switching on spends the use once, taking it back leaves the state on, and switching off gives nothing back", () => {
	const {states: [frost], resources} = sheetOf([FROST]);
	const id = resources[0].id;
	const s = newState();
	pickState(s, frost, "on", resources);
	assert.deepEqual([s.modes, s.resourcesUsed[id], s.paid], [{"state-frost-skin": "on"}, 1, {"state-frost-skin": {[id]: 1}}]);
	pickState(s, frost, "on", resources);
	assert.equal(s.resourcesUsed[id], 1);
	assert.deepEqual(validateState(s).paid, s.paid);
	takeBack(s, frost, resources);
	assert.deepEqual([s.modes, s.resourcesUsed[id], s.paid], [{"state-frost-skin": "on"}, 0, undefined]);
	pickState(s, frost, null, resources);
	pickState(s, frost, "on", resources);
	pickState(s, frost, null, resources);
	assert.deepEqual([s.modes, s.resourcesUsed[id], s.paid], [undefined, 1, undefined]);
});

test("without enough left, the state still goes on and nothing is spent", () => {
	const {states: [frost], resources} = sheetOf([FROST]);
	const s = {...newState(), resourcesUsed: {[resources[0].id]: 2}};
	pickState(s, frost, "on", resources);
	assert.deepEqual([s.modes, s.resourcesUsed[resources[0].id], s.paid], [{"state-frost-skin": "on"}, 2, undefined]);
});

test("a rest that ends the state also ends the offer to take the use back", () => {
	const {states: [frost], resources} = sheetOf([FROST]);
	const state = newState();
	pickState(state, frost, "on", resources);
	const {sheet} = run({features: [FROST], char: {state}});
	const after = restState({ruleset: "2024", state}, sheet, "short");
	assert.deepEqual([after.modes, after.paid, after.resourcesUsed[resources[0].id]], [undefined, undefined, 1]);
});
