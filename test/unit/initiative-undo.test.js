import {test} from "node:test";
import assert from "node:assert/strict";
import {addCombatants, endFight, moveCombatant, removeCombatant, setInits, sortInitiative, startFight, stepTurn, toggleCondition, undoStep} from "../../shared/initiative.js";
import {InitSync, MAX_STEPS} from "../../client/src/lib/init-sync.js";

const c = (id, init = null, extra = {}) => ({id, kind: "npc", name: id, init, initBonus: 0, conditions: [], hp: 10, hpMax: 10, ...extra});
const pc = (id, init, extra) => c(id, init, {kind: "pc", characterId: `hero-${id}`, ...extra});
const list = (...combatants) => ({round: 1, turn: 0, started: false, version: 1, combatants});
const show = i => `${i.started ? i.round : "-"} ${i.combatants.map((x, at) => `${at === i.turn && i.started ? "*" : ""}${x.id}:${x.init ?? "-"}`).join(" ")}`;
const hp = (id, n) => i => ({...i, combatants: i.combatants.map(x => (x.id === id ? {...x, hp: n} : x))});
/** The list after a step, a change of somebody else and the undo of the step. */
const undone = (before, step, later = i => i) => {
	const after = step(before);
	return undoStep({before, after}, {...later(after), version: 2});
};

test("the undo takes back each kind of step", () => {
	const fight = stepTurn(moveCombatant(startFight(list(pc("a", 20), c("b", 15), c("d", 15), c("e", 5))), "e", -1), 1);
	assert.equal(show(fight), "1 a:20 *b:15 e:5 d:15");
	const steps = {
		damage: hp("b", 3), removed: i => removeCombatant(i, "e"), "removed at its turn": i => removeCombatant(i, "b"), last: i => removeCombatant(i, "d"),
		move: i => moveCombatant(i, "e", -1), turn: i => stepTurn(i, 1), "turn before": i => stepTurn(i, -1), sort: sortInitiative, end: endFight,
		value: i => setInits(i, {d: 30}), added: i => addCombatants(i, [c("new", 17)]), condition: i => toggleCondition(i, "b", "dizzy|hb"),
	};
	for (const [name, step] of Object.entries(steps)) {
		const {version, removed = [], usedNames = [], ...back} = undone(fight, step);
		const {version: _, ...was} = fight;
		assert.deepEqual(back, was, name);
		assert.deepEqual(removed, [], "a monster that is back is not a removed one");
		assert.deepEqual(usedNames, name === "added" ? ["new"] : [], "only a monster that is gone keeps its number");
		assert.equal(version, 2, "the undo goes on top of the newest list");
	}
	const round = stepTurn(stepTurn(fight, 1), 1);
	assert.equal(show(undone(round, i => stepTurn(i, 1))), show(round), "a turn into the next round");
});

test("before the fight, the undo keeps the order that the DM made", () => {
	const open = list(c("a"), c("b", 9), pc("d", 12), c("e", 3));
	assert.equal(show(undone(open, startFight)), "- a:- b:9 d:12 e:3");
	assert.equal(show(undone(open, i => removeCombatant(i, "b"))), "- a:- b:9 d:12 e:3");
	assert.equal(show(undone(open, i => ({...i, combatants: []}))), "- a:- b:9 d:12 e:3");
});

test("a value that a player sent after the step stays", () => {
	const open = list(c("a", 9), pc("b", null));
	const send = value => i => setInits(i, {b: value});
	assert.equal(show(undone(open, i => setInits(i, {a: 3}), send(18))), "- a:9 b:18");
	const fight = startFight(list(c("a", 9), pc("b", 4), c("d", 2)));
	assert.equal(show(undone(fight, i => removeCombatant(i, "d"), send(18))), "1 b:18 *a:9 d:2");
	// The players get an empty value at the end of the fight. The one for the next fight is newer than the old one.
	assert.equal(show(undone(stepTurn(fight, 1), endFight, send(18))), "1 *b:18 a:9 d:2");
	const hit = undone(fight, hp("a", 1), i => toggleCondition(i, "a", "dizzy|hb"));
	assert.deepEqual([hit.combatants[0].hp, hit.combatants[0].conditions], [10, ["dizzy|hb"]], "the change of the second tab of the DM");
});

test("a player who comes in after the step stays, once and at the right place", () => {
	const fight = startFight(list(c("a", 9), pc("b", 4), c("d", 2)));
	assert.equal(show(undone(fight, i => removeCombatant(i, "d"), i => addCombatants(i, [pc("z", 5)]))), "1 *a:9 z:5 b:4 d:2");
	const again = i => addCombatants(i, [{...pc("b", 7), id: "b2"}]);
	assert.equal(show(undone(fight, i => removeCombatant(i, "b"), again)), "1 *a:9 b2:7 d:2");
	const empty = undone(fight, i => ({...i, round: 1, turn: 0, started: false, combatants: []}), again);
	assert.equal(show(empty), "1 *a:9 b2:7 d:2");
});

test("the turn that went on in another tab stays", () => {
	const fight = startFight(list(c("a", 9), c("b", 4), c("d", 2)));
	assert.equal(show(undone(fight, i => stepTurn(i, 1), i => stepTurn(i, 1))), "1 a:9 b:4 *d:2");
});

function page (start, steps) {
	const s = {server: start, shown: null};
	s.sync = new InitSync({
		steps, onShow: x => (s.shown = x), setTimer: () => 0, clearTimer: () => {},
		send: async ({initiative, version}) => (version === s.server.version ? {initiative: structuredClone(s.server = {...structuredClone(initiative), version: version + 1})} : {initiative: structuredClone(s.server), stale: true}),
	});
	s.sync.receive(structuredClone(start));
	return s;
}

test("sync: the steps have names, and the undo goes to the server", async () => {
	const s = page(startFight(list(c("a", 9), pc("b", 4))));
	assert.equal(s.sync.lastStep, null);
	s.sync.undo();
	s.sync.change(hp("a", 3), "a: 7 damage");
	s.sync.change(i => moveCombatant(i, "a", -1), "a up");
	assert.equal(s.sync.lastStep, "a: 7 damage", "a step without a change does not count");
	await s.sync.flush();
	s.server = {...setInits(s.server, {b: 12}), version: 9};
	s.sync.receive(structuredClone(s.server));
	s.sync.change(i => stepTurn(i, 1), "Next turn");
	s.sync.undo();
	assert.equal(s.sync.lastStep, "a: 7 damage");
	s.sync.undo();
	assert.equal(s.sync.lastStep, null);
	await s.sync.flush();
	assert.equal(show(s.server), "1 b:12 *a:9");
	assert.equal(s.server.combatants[1].hp, 10);
});

test("sync: the last 30 steps stay, also when the page opens again", () => {
	const steps = [];
	const s = page(startFight(list(c("a", 9))), steps);
	for (let i = 0; i < MAX_STEPS + 5; i++) s.sync.change(hp("a", 100 + i), `step ${i}`);
	assert.deepEqual([steps.length, steps[0].name, MAX_STEPS], [30, "step 5", 30]);
	const again = page(s.shown, steps);
	again.sync.undo();
	assert.equal(again.shown.combatants[0].hp, 100 + MAX_STEPS + 3);
});

test("sync: a step at the card of a sidekick goes back there, and stays when that fails", async () => {
	const s = page(startFight(list(c("a", 9), c("b", 4))));
	const done = [];
	let works = false;
	s.sync.change(hp("a", 3), "a: 7 damage");
	s.sync.addStep("Tib: 2 damage", async () => done.push("heal 2") && works);
	assert.equal(s.sync.lastStep, "Tib: 2 damage");
	await s.sync.undo();
	assert.equal(s.sync.lastStep, "Tib: 2 damage");
	works = true;
	await s.sync.undo();
	assert.deepEqual([s.sync.lastStep, done, s.shown.combatants[0].hp], ["a: 7 damage", ["heal 2", "heal 2"], 3]);
	await s.sync.undo();
	assert.equal(s.shown.combatants[0].hp, 10);
});

test("sync: a step at the card of a sidekick that is gone does not block the older steps", async () => {
	const s = page(startFight(list(c("a", 9), c("b", 4))));
	s.sync.change(hp("a", 3), "a: 7 damage");
	s.sync.addStep("Tib: 2 damage", async () => null);
	await s.sync.undo();
	assert.equal(s.sync.lastStep, "a: 7 damage");
	await s.sync.undo();
	assert.equal(s.shown.combatants[0].hp, 10);
});

test("two equal values keep their order after an undo, but not over a later move", () => {
	const fight = startFight(list(c("a", 6), c("b", 6), c("c", 3)));
	assert.equal(show(undone(fight, i => setInits(i, {a: 11}))), show(fight));
	assert.equal(show(undone(fight, i => setInits(i, {a: 11}), i => stepTurn(i, 1))), "1 a:6 *b:6 c:3", "the turn of now stays");
	assert.equal(show(undone(fight, i => setInits(i, {a: 11}), i => moveCombatant(i, "c", -1))).split(" ").filter(x => !/a:/.test(x)).join(" "), "1 c:3 b:6", "the order that the DM made after the step stays");
	const late = undone(fight, i => setInits(i, {a: 11}), i => addCombatants(i, [c("new", 6)]));
	assert.deepEqual(late.combatants.map(x => x.id).filter(id => id !== "new"), ["a", "b", "c"]);
});
