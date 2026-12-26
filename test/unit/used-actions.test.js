// The switches "Action", "Bonus Action" and "Reaction" on the sheet: when a fight clears them.
import {test} from "node:test";
import assert from "node:assert/strict";
import {endFight, startFight, stepTurn, EMPTY_INITIATIVE} from "../../shared/initiative.js";
import {NOTHING_USED, followFight, readUsed, toggleUsed} from "../../shared/used-actions.js";

const HERO = "a".repeat(32);
const pc = (id, init, characterId) => ({id, kind: "pc", name: id, init, initBonus: 0, hidden: false, ...(characterId ? {characterId} : {})});
const npc = (id, init, hidden = false) => ({id, kind: "npc", name: id, init, initBonus: 0, hidden});
const fight = (...combatants) => startFight({...EMPTY_INITIATIVE, combatants});
/** What a player gets, as in `server/api.js`. */
const forPlayer = init => ({
	round: init.round, started: init.started, combatants: init.combatants.filter(c => !c.hidden),
	currentId: init.started && init.combatants[init.turn] && !init.combatants[init.turn].hidden ? init.combatants[init.turn].id : null,
});
const used = (state, ...types) => ({...state, used: types});

for (const [who, view] of [["the DM", init => init], ["a player", forPlayer]]) {
	test(`the own turn clears the switches, and the turn of somebody else does not (answer for ${who})`, () => {
		let init = fight(npc("wolf", 20), pc("hero", 15, HERO), npc("bear", 10));
		let s = followFight(used(NOTHING_USED, "reaction"), view(init), HERO);
		assert.deepEqual(s.used, ["reaction"], "a reaction before the first own turn stays");
		init = stepTurn(init, 1);
		s = followFight(s, view(init), HERO);
		assert.deepEqual(s.used, []);
		s = used(s, "action", "bonus");
		assert.equal(followFight(s, view(init), HERO), s, "a second event of the same turn changes nothing");
		init = stepTurn(init, 1);
		s = followFight(s, view(init), HERO);
		assert.deepEqual(s.used, ["action", "bonus"]);
		init = stepTurn(init, 1);
		s = followFight(s, view(init), HERO);
		assert.deepEqual(s.used, ["action", "bonus"], "a new round alone is not the own turn");
		s = followFight(s, view(stepTurn(init, 1)), HERO);
		assert.deepEqual(s.used, []);
	});

	test(`alone in the fight, each round is a new turn (answer for ${who})`, () => {
		let init = fight(pc("hero", 15, HERO));
		let s = used(followFight(NOTHING_USED, view(init), HERO), "action");
		init = stepTurn(init, 1);
		s = followFight(s, view(init), HERO);
		assert.deepEqual(s.used, []);
		assert.deepEqual(followFight(used(s, "bonus"), view(stepTurn(init, 1)), HERO).used, []);
	});

	test(`a sheet that was closed for some turns catches up (answer for ${who})`, () => {
		let init = stepTurn(fight(npc("wolf", 20), pc("hero", 15, HERO), npc("bear", 10)), 1);
		const s = used(followFight(NOTHING_USED, view(init), HERO), "action", "reaction");
		init = stepTurn(init, 1);
		assert.deepEqual(followFight(s, view(init), HERO).used, ["action", "reaction"], "still the same round");
		for (let i = 0; i < 3; i++) init = stepTurn(init, 1);
		assert.equal(init.combatants[init.turn].id, "bear");
		assert.deepEqual(followFight(s, view(init), HERO).used, [], "the own turn began while the sheet was closed");
	});
}

test("a new fight clears what stands from an older one, and the end of a fight does not", () => {
	const first = fight(pc("hero", 15, HERO), npc("wolf", 10));
	const s = used(followFight(NOTHING_USED, first, HERO), "action");
	const over = followFight(s, endFight(first), HERO);
	assert.deepEqual(over.used, ["action"], "only the button clears it without a fight");
	assert.deepEqual(followFight(over, first, HERO).used, [], "round 1 of the next fight counts again");
	// The sheet did not see the end of the first fight.
	assert.deepEqual(followFight(s, fight(npc("wolf", 20), pc("hero", 15, HERO)), HERO).used, []);
});

test("without a fight, or when the character is not in it, nothing changes", () => {
	const s = used(NOTHING_USED, "bonus");
	assert.equal(followFight(s, EMPTY_INITIATIVE, HERO), s);
	assert.equal(followFight(s, fight(npc("wolf", 20), pc("other", 15, "b".repeat(32)), pc("name only", 3)), HERO), s);
	assert.equal(followFight(s, null, HERO), s);
});

test("while a hidden figure has its turn, a player keeps the switches of the round", () => {
	let init = stepTurn(fight(npc("wolf", 20), pc("hero", 15, HERO), npc("ghost", 10, true), npc("bear", 5)), 1);
	let s = used(followFight(NOTHING_USED, forPlayer(init), HERO), "action");
	init = stepTurn(init, 1);
	assert.equal(forPlayer(init).currentId, null);
	assert.equal(followFight(s, forPlayer(init), HERO), s);
	s = followFight(s, forPlayer(stepTurn(init, 1)), HERO);
	assert.deepEqual(s.used, ["action"]);
});

test("the switches turn on and off, and a broken value from the browser is empty", () => {
	let s = toggleUsed(NOTHING_USED, "action");
	s = toggleUsed(s, "reaction");
	assert.deepEqual(s.used, ["action", "reaction"]);
	assert.deepEqual(toggleUsed(s, "reaction").used, ["action"]);
	assert.deepEqual(readUsed(JSON.parse(JSON.stringify(s))), s);
	for (const broken of [null, 5, "x", [], {used: "action"}, {used: ["nothing"], turn: -1}]) assert.deepEqual(readUsed(broken), NOTHING_USED);
});
