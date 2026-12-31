// The line of the sheet about the running fight: what the player reads, and that it says no more than the page "Initiative".
import {test} from "node:test";
import assert from "node:assert/strict";
import {initiativeViews} from "../../server/initiative-view.js";
import {readEvent} from "../../client/src/backend/static/answers.js";
import {addCombatants, endFight, startFight, stepTurn, EMPTY_INITIATIVE} from "../../shared/initiative.js";
import {fightLine} from "../../shared/fight-line.js";

const HERO = "a".repeat(32);
const FRIEND = "b".repeat(32);
const pc = (name, init, characterId) => ({id: `figure-${name}`, kind: "pc", name, init, initBonus: 0, conditions: [], hidden: false, characterId});
const npc = (name, init, more = {}) => ({id: `figure-${name}`, kind: "npc", name, init, initBonus: 0, conditions: [], hidden: false, hp: 7, hpMax: 7, ...more});
const fight = (...combatants) => startFight({...EMPTY_INITIATIVE, combatants});
const turns = (init, n) => (n ? turns(stepTurn(init, 1), n - 1) : init);

const {view} = initiativeViews({find: () => null, entryOf: () => null, mayUse: () => false});
const atServer = init => view({dmId: "dm", initiative: init}, "player");
const VIEWS = [["the server", atServer], ["the table of another browser", init => readEvent("initiative", atServer(init))]];

for (const [who, seen] of VIEWS) {
	const line = (init, id = HERO) => fightLine(seen(init), id);

	test(`the turn goes around: who has it, who is next, and the own turn (answer of ${who})`, () => {
		const init = fight(npc("Wolf", 20), pc("Hero", 15, HERO), npc("Bear", 10));
		assert.deepEqual(line(init), {round: 1, current: "Wolf", next: "Hero", isOwn: false, isOwnNext: true, needsValue: false});
		assert.deepEqual(line(turns(init, 1)), {round: 1, current: "Hero", next: "Bear", isOwn: true, isOwnNext: false, needsValue: false});
		assert.deepEqual(line(turns(init, 2)), {round: 1, current: "Bear", next: "Wolf", isOwn: false, isOwnNext: false, needsValue: false});
		assert.equal(line(turns(init, 3)).round, 2);
	});

	test(`before and after the fight there is no line (answer of ${who})`, () => {
		const init = fight(npc("Wolf", 20), pc("Hero", 15, HERO));
		assert.equal(line({...init, started: false}), null);
		assert.equal(line(endFight(init)), null);
		assert.equal(line(EMPTY_INITIATIVE), null);
	});

	test(`a hidden figure has no name in the line, on its turn and before it (answer of ${who})`, () => {
		const init = fight(npc("Wolf", 20), npc("Ghost", 15, {hidden: true}), pc("Hero", 10, HERO));
		assert.equal(line(init).next, "Hero");
		assert.deepEqual(line(turns(init, 1)), {round: 1, current: null, next: null, isOwn: false, isOwnNext: false, needsValue: false});
		assert.equal(line(turns(init, 2)).isOwn, true);
	});

	test(`a figure with a name for the players has only that one (answer of ${who})`, () => {
		const init = fight(npc("Strahd", 20, {playersName: "A pale man"}), pc("Hero", 15, HERO), npc("Vampire", 10, {playersName: "A shadow"}));
		assert.equal(line(init).current, "A pale man");
		assert.equal(line(turns(init, 1)).next, "A shadow");
	});

	test(`a player who comes into the running fight reads that the value is missing (answer of ${who})`, () => {
		const init = fight(npc("Wolf", 20), pc("Friend", 15, FRIEND));
		assert.equal(line(init).needsValue, true);
		assert.equal(line(init, FRIEND).needsValue, false);
		assert.equal(line(addCombatants(init, [pc("Hero", null, HERO)])).needsValue, true);
		assert.equal(line(addCombatants(init, [pc("Hero", 17, HERO)])).needsValue, false);
	});

	test(`alone in the fight, nobody is next (answer of ${who})`, () => {
		const {isOwn, next} = line(fight(pc("Hero", 15, HERO)));
		assert.deepEqual({isOwn, next}, {isOwn: true, next: null});
	});
}

test("the DM with an own character reads the turn from the full list", () => {
	const init = fight(npc("Wolf", 20), pc("Hero", 15, HERO));
	assert.equal(fightLine(init, HERO).current, "Wolf");
	assert.equal(fightLine(turns(init, 1), HERO).isOwn, true);
});

test("without an answer there is no line", () => {
	assert.equal(fightLine(null, HERO), null);
});
