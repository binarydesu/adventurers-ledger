// What happened in a fight: the monsters that the DM removed, and the report for a note.
import {test} from "node:test";
import assert from "node:assert/strict";
import {addWaiting, emptyList, endFight, fightReport, joinWaiting, mergeInitiative, removeCombatant, removedOf, startFight, stepTurn, undoStep, MAX_REMOVED} from "../../shared/initiative.js";

const c = (id, extra = {}) => ({id, kind: "npc", name: id, init: null, initBonus: 0, conditions: [], hidden: false, hp: 10, hpMax: 10, ...extra});
const list = (...combatants) => ({round: 1, turn: 0, started: false, version: 1, combatants});
const gone = i => removedOf(i).map(x => x.id).join(" ");

test("a monster with 0 hit points is defeated, one that the DM removed is removed, and all others are not defeated", () => {
	let i = startFight(list(
		c("Anna", {kind: "pc", hp: undefined, hpMax: undefined}), c("dead", {hp: 0}), c("under", {hp: -4}), c("alive", {hp: 1}), c("paper", {hp: null, hpMax: null}),
		c("fled"), c("fallen", {hp: 0}), c("lurker", {hidden: true}), c("shadow", {hidden: true}), c("Ben", {kind: "pc"}),
	));
	i = addWaiting(i, [c("reserve", {arrives: 9})]);
	for (const id of ["fled", "fallen", "shadow", "Ben"]) i = removeCombatant(i, id);
	assert.deepEqual(fightReport({...i, round: 4}), {
		rounds: 4, characters: [{name: "Anna", hidden: false}],
		monsters: [
			{name: "dead", state: "defeated", hidden: false}, {name: "under", state: "defeated", hidden: false}, {name: "alive", state: "alive", hidden: false},
			{name: "paper", state: "alive", hidden: false}, {name: "lurker", state: "alive", hidden: true},
			{name: "fled", state: "removed", hidden: false}, {name: "fallen", state: "defeated", hidden: false}, {name: "shadow", state: "removed", hidden: true},
		],
	});
});

test("the list of the removed monsters lives only during a fight", () => {
	const open = list(c("a"), c("b"), c("c"));
	assert.equal(gone(removeCombatant(open, "a")), "", "before the fight, nobody leaves it");
	const i = removeCombatant(startFight(open), "a");
	assert.equal(gone(i), "a");
	assert.deepEqual([gone(endFight(i)), gone(emptyList(i)), gone(startFight(endFight(i)))], ["", "", ""]);
	let many = startFight(list(...Array.from({length: MAX_REMOVED + 5}, (_, n) => c(`m${n}`))));
	for (let n = 0; n < MAX_REMOVED + 5; n++) many = removeCombatant(many, `m${n}`);
	assert.deepEqual([removedOf(many).length, removedOf(many)[0].id], [MAX_REMOVED, "m5"]);
});

test("two tabs remove monsters, and the undo brings one back", () => {
	const base = startFight(list(c("a"), c("b"), c("d")));
	const out = mergeInitiative(base, removeCombatant(removeCombatant(base, "a"), "d"), {...removeCombatant(removeCombatant(base, "b"), "d"), version: 2});
	assert.deepEqual(gone(out).split(" ").sort(), ["a", "b", "d"]);
	assert.equal(gone(mergeInitiative(base, endFight(base), removeCombatant(base, "b"))), "", "one tab ends the fight");
	const after = removeCombatant(base, "b");
	assert.equal(gone(undoStep({before: base, after}, removeCombatant(after, "a"))), "a");
	const ended = endFight(after);
	assert.deepEqual(undoStep({before: after, after: ended}, ended), after);
	assert.ok(!("removed" in mergeInitiative(base, stepTurn(base, 1), base)), "a list without the field stays as it is");
	const wave = addWaiting(base, [c("late", {arrives: 1})]);
	assert.equal(gone(removeCombatant(joinWaiting(wave, ["late"]), "late")), "late");
});
