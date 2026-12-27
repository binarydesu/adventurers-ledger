// Monsters that arrive in a later round: they wait in a list of their own, and join the fight on a click of the DM.
import {test} from "node:test";
import assert from "node:assert/strict";
import {parseEncounter} from "../../shared/encounter-plan.js";
import {addCombatants, addWaiting, arrivingNow, endFight, joinWaiting, mergeInitiative, patchWaiting, removeWaiting, setInits, startFight, stepTurn, undoStep, waves} from "../../shared/initiative.js";

const c = (id, init = null, extra = {}) => ({id, kind: "npc", name: id, init, initBonus: 0, conditions: [], ...extra});
const later = (id, arrives, extra = {}) => c(id, null, {arrives, ...extra});
const list = (...combatants) => ({round: 1, turn: 0, started: false, version: 1, combatants});
const turn = i => i.combatants[i.turn]?.id;
const ids = i => i.combatants.map(x => x.id).join(" ");
const waiting = i => (i.waiting || []).map(x => `${x.id}:${x.arrives}`).join(" ");
const fight = () => addWaiting(startFight(list(c("a", 20), c("b", 10))), [later("x", 2, {init: 15}), later("y", 2), later("z", 4)]);

test("a waiting monster has no turn until the DM adds it, and the turn and the round stay right", () => {
	let i = fight();
	assert.equal(ids(i), "a b");
	assert.deepEqual(arrivingNow(i), []);
	i = stepTurn(stepTurn(i, 1), 1);
	assert.deepEqual([i.round, turn(i), arrivingNow(i).map(w => w.id)], [2, "a", ["x", "y"]]);
	i = stepTurn(i, 1);
	i = joinWaiting(i, ["x", "y"]);
	assert.deepEqual([ids(i), turn(i), i.round, waiting(i)], ["a x b y", "b", 2, "z:4"]);
	assert.ok(i.combatants.every(x => !("arrives" in x) && !("told" in x)));
	assert.equal(waiting(endFight(i)), "", "the end of the fight removes them too");
	assert.equal(arrivingNow(addWaiting(list(), [later("x", 1)])).length, 0, "nothing arrives before the fight");
});

test("the DM sees the message once, and again after a new round", () => {
	let i = stepTurn(stepTurn(fight(), 1), 1);
	i = patchWaiting(i, ["x", "y"], {told: true});
	assert.deepEqual(arrivingNow(stepTurn(stepTurn(i, 1), 1)), []);
	i = patchWaiting(i, ["x"], {arrives: 3, told: false});
	assert.deepEqual(arrivingNow(i), []);
	assert.deepEqual(arrivingNow({...i, round: 3}).map(w => w.id), ["x"]);
	assert.equal(waiting(removeWaiting(i, ["x", "z"])), "y:2");
});

test("one line for the monsters of one kind that arrive together", () => {
	const i = addWaiting(list(), [later("1", 3, {name: "Wolf 2", monsterKey: "wolf|t"}), later("2", 3, {name: "Wolf 3", monsterKey: "wolf|t"}), later("3", 2, {name: "Wolf 4", monsterKey: "wolf|t"}), later("4", 3, {name: "Agent 7"})]);
	assert.deepEqual(waves(i).map(w => [w.arrives, w.name, w.ids]), [[2, "Wolf 4", ["3"]], [3, "Wolf", ["1", "2"]], [3, "Agent 7", ["4"]]]);
	assert.deepEqual(waves(list()), [], "an old list has none");
});

test("two tabs and the waiting monsters: nobody is in both lists", () => {
	const base = fight();
	const joined = joinWaiting(base, ["x"]);
	for (const other of [patchWaiting(base, ["x", "y"], {arrives: 5}), removeWaiting(base, ["x"]), joined]) for (const [mine, theirs] of [[joined, other], [other, joined]]) {
		const out = mergeInitiative(base, mine, {...theirs, version: 2});
		assert.equal(ids(out), "a x b");
		assert.ok(!waiting(out).includes("x"));
	}
	const out = mergeInitiative(base, patchWaiting(base, ["z"], {arrives: 3}), addWaiting(setInits(base, {b: 1}), [later("new", 6)]));
	assert.deepEqual([waiting(out), out.combatants[1].init], ["x:2 y:2 z:3 new:6", 1]);
	const old = startFight(list(c("a", 1)));
	assert.ok(!("waiting" in mergeInitiative(old, stepTurn(old, 1), old)), "a list without the field stays as it is");
});

test("the undo knows the waiting monsters", () => {
	const before = fight();
	const back = (step, change = i => i) => {
		const after = step(before);
		return undoStep({before, after}, {...change(after), version: 2});
	};
	for (const step of [i => joinWaiting(i, ["x", "y"]), i => removeWaiting(i, ["x"]), i => patchWaiting(i, ["x"], {arrives: 9}), endFight, i => ({...i, combatants: [], waiting: []})]) {
		const {usedNames = [], ...rest} = back(step);
		assert.deepEqual([{...rest, version: 1}, usedNames], [before, []]);
	}
	const after = back(i => stepTurn(i, 1), i => patchWaiting(i, ["x"], {told: true}));
	assert.equal(after.waiting[0].told, true, "what came later stays");
	assert.equal(ids(back(i => joinWaiting(i, ["x"]), i => addCombatants(i, [c("late", 12)]))), "a late b");
});

test("an encounter stores the round of a line, and an old one has none", () => {
	const parse = monster => parseEncounter({name: "Bridge", monsters: [{key: "wolf|t", name: "Wolf", cr: "1", count: 2, ...monster}]}, {id: "enc-000001", version: 1, isId: () => true}).monsters[0];
	assert.equal(parse({arrives: 3}).arrives, 3);
	assert.deepEqual(parse({}), {key: "wolf|t", name: "Wolf", cr: "1", count: 2});
	assert.deepEqual(parse({arrives: null}), parse({}));
	for (const arrives of [0, 1, 100, 2.5, "3"]) assert.throws(() => parse({arrives}));
});
