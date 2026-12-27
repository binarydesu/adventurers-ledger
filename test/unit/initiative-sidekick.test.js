// A sidekick in the initiative list: it is on the side of the group, and it stands in the list once.
import {test} from "node:test";
import assert from "node:assert/strict";
import {addCombatants, endFight, fightReport, mergeInitiative, newPlayer, newSidekick, removeCombatant, startFight, undoStep} from "../../shared/initiative.js";

let n = 0;
const newId = () => `id${++n}`;
const card = {id: "npc1", name: "Tib", playersName: "Guide", token: null, ac: 13, hp: 7, hpMax: 9, init: 2};
const tib = (more = {}) => ({...newSidekick(card, newId), ...more});
const wolf = {id: "wolf", kind: "npc", name: "Wolf", init: 4, hp: 0, hpMax: 9, conditions: []};
const start = (...combatants) => ({round: 1, turn: 0, started: false, version: 1, combatants});

test("the end of the fight keeps the players and the sidekicks", () => {
	const end = endFight(startFight(start(newPlayer({name: "Ann"}, newId), tib({init: 12, conditions: ["prone|x"]}), {...wolf})));
	assert.deepEqual(end.combatants.map(c => [c.name, c.init, c.conditions, c.hp]).sort(), [["Ann", null, [], undefined], ["Tib", null, [], 7]]);
});

test("the report names a sidekick with the characters, with its name for the players", () => {
	const fight = startFight(start(newPlayer({name: "Ann", init: 9}, newId), tib({init: 5}), wolf));
	const report = fightReport(fight);
	assert.deepEqual([report.characters.map(c => c.name), report.monsters.map(c => c.name)], [["Ann", "Guide"], ["Wolf"]]);
	assert.deepEqual(removeCombatant(fight, fight.combatants[1].id).removed ?? [], [], "it is no removed monster");
});

test("the DM adds the party while a player sends the value of a sidekick: it is there once, with the value", () => {
	const base = start();
	const [mine, theirs] = [addCombatants(base, [tib(), newPlayer({name: "Ann"}, newId)]), addCombatants(base, [tib({init: 15})])];
	const merged = mergeInitiative(base, mine, theirs);
	assert.deepEqual(merged.combatants.map(c => [c.name, c.init]).sort(), [["Ann", null], ["Tib", 15]]);
	const plain = addCombatants(base, [{...tib(), sidekick: undefined}]);
	assert.equal(mergeInitiative(base, plain, theirs).combatants.length, 2, "a monster from the same NPC is another combatant");
});

test("the undo of another step keeps the hit points that a player changed in the meantime", () => {
	const before = startFight(start(tib({id: "t", init: 9}), {...wolf, hp: 9}));
	const after = removeCombatant(before, "wolf");
	const now = {...after, combatants: after.combatants.map(c => ({...c, hp: 2}))};
	assert.deepEqual(undoStep({before, after}, now).combatants.map(c => [c.id, c.hp]), [["t", 2], ["wolf", 9]]);
});

test("the next fight starts with the name for the players again", () => {
	const shown = startFight(start(tib({revealed: true, init: 5}), wolf));
	assert.deepEqual(endFight(shown).combatants.map(c => [c.name, "revealed" in c]), [["Tib", false]]);
});
