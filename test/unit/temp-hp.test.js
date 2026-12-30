// Temporary hit points of monsters, NPCs and sidekicks in the initiative.
import {test} from "node:test";
import assert from "node:assert/strict";
import {changeHp} from "../../shared/hp-change.js";
import {readInitiative} from "../../server/initiative-state.js";
import {mergeInitiative, undoStep} from "../../shared/initiative.js";
import {readEvent} from "../../client/src/backend/static/answers.js";

const wolf = (more = {}) => ({id: "wolf00000001", kind: "npc", name: "Wolf", init: 4, hp: 9, hpMax: 9, conditions: [], ...more});
const list = (...combatants) => ({round: 1, turn: 0, started: false, combatants});
const read = c => readInitiative(list(c), {fail: m => new Error(m), isMember: () => false, isSidekick: () => false}).combatants[0];

test("damage takes the temporary hit points first", () => {
	assert.deepEqual(changeHp({hp: 9, tempHp: 5}, 9, {kind: "damage", n: 3}), {hp: 9, tempHp: 2});
	assert.deepEqual(changeHp({hp: 9, tempHp: 5}, 9, {kind: "damage", n: 7}), {hp: 7, tempHp: 0});
	assert.deepEqual(changeHp({hp: 15}, 9, {kind: "damage", n: 1}), {hp: 14, tempHp: 0}, "more than the maximum stays");
});

test("new temporary hit points do not add up, the field sets them, and healing leaves them", () => {
	assert.deepEqual(changeHp({hp: 4, tempHp: 5}, 9, {kind: "temp", n: 3}), {hp: 4, tempHp: 5});
	assert.deepEqual(changeHp({hp: 4, tempHp: 5}, 9, {kind: "temp", n: 8}), {hp: 4, tempHp: 8});
	assert.deepEqual(changeHp({hp: 4, tempHp: 5}, 9, {kind: "setTemp", n: 2}), {hp: 4, tempHp: 2});
	assert.deepEqual(changeHp({hp: 4, tempHp: 5}, 9, {kind: "heal", n: 20}), {hp: 9, tempHp: 5});
});

test("a step back changes each value by its own amount", () => {
	assert.deepEqual(changeHp({hp: 7, tempHp: 0}, 9, {kind: "revert", hp: 2, tempHp: 5}), {hp: 9, tempHp: 5});
	assert.deepEqual(changeHp({hp: 9, tempHp: 0}, 9, {kind: "revert", hp: -2, tempHp: -5}), {hp: 7, tempHp: 0});
});

test("a wrong change gives nothing", () => {
	for (const op of [{kind: "x", n: 1}, {kind: "temp", n: -1}, {kind: "setTemp", n: 1000}, {kind: "damage", n: 1.5}, {kind: "revert", hp: "1", tempHp: 0}]) {
		assert.equal(changeHp({hp: 9}, 9, op), null, JSON.stringify(op));
	}
});

test("the list keeps temporary hit points, and a list without them stays as it was", () => {
	assert.equal(read(wolf({tempHp: 5})).tempHp, 5);
	assert.equal(read(wolf({tempHp: 5000})).tempHp, 999);
	for (const c of [wolf(), wolf({tempHp: 0}), wolf({tempHp: -3}), wolf({hpMax: null, tempHp: 5})]) assert.ok(!("tempHp" in read(c)));
});

test("temporary hit points that are used up stay away after a merge and come back with a step back", () => {
	const [before, after] = [list(wolf({tempHp: 5})), list(wolf())];
	assert.equal(mergeInitiative(before, after, before).combatants[0].tempHp, undefined);
	assert.equal(undoStep({before, after}, after).combatants[0].tempHp, 5);
	assert.equal(undoStep({before: after, after: before}, before).combatants[0].tempHp, undefined);
});

test("a player at a table gets the temporary hit points of a sidekick with access only", () => {
	const of = more => readEvent("initiative", {combatants: [{id: "tib000000001", kind: "npc", name: "Tib", hp: 7, hpMax: 9, tempHp: 4, ...more}]}).combatants[0];
	assert.equal(of({sidekickId: "npc000000001"}).tempHp, 4);
	assert.equal(of({}).tempHp, undefined);
});
