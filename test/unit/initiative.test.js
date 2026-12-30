import {test} from "node:test";
import assert from "node:assert/strict";
import {addCombatants, endFight, isRunning, mergeInitiative, moveCombatant, readInit, removeCombatant, setInits, startFight, stepTurn, turnWithout, EMPTY_INITIATIVE} from "../../shared/initiative.js";
import {InitSync} from "../../client/src/lib/init-sync.js";

const c = (id, init = null, extra = {}) => ({id, kind: "npc", name: id, init, initBonus: 0, ...extra});
const list = (...combatants) => ({...EMPTY_INITIATIVE, version: 1, combatants});
const show = i => i.combatants.map(x => `${x.id}:${x.init ?? "-"}`).join(" ");
const turn = i => i.combatants[i.turn]?.id;

test("a typed value: a number, or nothing", () => {
	assert.deepEqual(["", " ", null, undefined, "x", "17", 3.9, "-4", 999, 0].map(readInit), [null, null, null, null, null, 17, 3, -4, 60, 0]);
});

test("before the start the order stays, and the start sorts with the open ones last", () => {
	let i = setInits(list(c("a"), c("b"), c("d", null, {initBonus: 3}), c("e")), {b: 15, d: "15", a: 3});
	assert.equal(show(i), "a:3 b:15 d:15 e:-");
	assert.equal(isRunning(i), false);
	i = startFight(i);
	assert.equal(show(i), "d:15 b:15 a:3 e:-");
	assert.equal(isRunning(i), true);
	assert.equal(isRunning({round: 2, turn: 0, combatants: [c("old", 4)]}), true, "a list from an older version runs");
});

test("in a running fight a value moves only its combatant, and the turn stays", () => {
	let i = stepTurn(startFight(list(c("a", 20), c("b", 15), c("d", 10), c("e"))), 1);
	i = moveCombatant(i, "d", -1);
	assert.equal(show(i), "a:20 d:10 b:15 e:-");
	assert.equal(turn(i), "b");
	i = setInits(i, {e: 18});
	assert.equal(show(i), "a:20 e:18 d:10 b:15");
	assert.equal(turn(i), "b");
	i = addCombatants(i, [c("late", 25)]);
	assert.equal(show(i), "late:25 a:20 e:18 d:10 b:15");
	assert.equal(turn(i), "b");
});

test("turns, rounds, and a combatant that leaves", () => {
	let i = startFight(list(c("a", 3), c("b", 2)));
	assert.equal(stepTurn(i, -1), i, "nothing is before the first turn");
	i = stepTurn(stepTurn(i, 1), 1);
	assert.deepEqual([i.round, turn(i)], [2, "a"]);
	i = stepTurn(i, -1);
	assert.deepEqual([i.round, turn(i)], [1, "b"]);
	assert.equal(turn(removeCombatant(i, "a")), "b");
	assert.equal(turn(removeCombatant(i, "b")), "a");
	const three = stepTurn(startFight(list(c("a", 9), c("b", 8), c("c", 7))), 1);
	assert.deepEqual(["a", "b", "c"].map(id => turn(removeCombatant(three, id))), ["b", "c", "b"], "nobody loses a turn");
});

test("the end of a fight keeps the players without a value", () => {
	const i = endFight(startFight(list(c("a", 3, {kind: "pc"}), c("b", 2))));
	assert.equal(show(i), "a:-");
	assert.deepEqual([i.started, i.round, i.turn], [false, 1, 0]);
});

test("merge: a roll of a player and the typing of the game master both count", () => {
	const base = list(c("a"), c("b"), c("gone"));
	const mine = removeCombatant(setInits(base, {a: 12}), "gone");
	const theirs = {...addCombatants(setInits(base, {b: 19}), [c("new", 7)]), version: 2};
	const out = mergeInitiative(base, mine, theirs);
	assert.equal(show(out), "a:12 b:19 new:7");
	assert.equal(out.version, 2);
	assert.equal(show(mergeInitiative(base, startFight(mine), theirs)), "b:19 a:12 new:7", "the start sorts what came in");
	const fight = {...startFight(list(c("a", 20), c("b", 15), c("d", 10))), version: 5};
	const moved = mergeInitiative(fight, stepTurn(fight, 1), {...setInits(fight, {d: 30}), version: 6});
	assert.equal(show(moved), "d:30 a:20 b:15");
	assert.equal(turn(moved), "b", "the own step counts for the same combatant");
});

test("merge: a character that both sides add is in the list once", () => {
	const hero = id => c(id, null, {kind: "pc", characterId: "hero"});
	const base = list(c("a"));
	const out = mergeInitiative(base, addCombatants(base, [hero("m1")]), {...addCombatants(base, [{...hero("t1"), init: 18}]), version: 2});
	assert.equal(show(out), "a:- t1:18");
	assert.equal(show(mergeInitiative(base, addCombatants(base, [{...hero("m1"), init: 7}]), addCombatants(base, [hero("t1")]))), "a:- t1:7");
	const fight = addCombatants(startFight(setInits(base, {a: 5})), [{...hero("m1"), init: 9}]);
	assert.equal(turn(mergeInitiative(startFight(base), fight, addCombatants(base, [hero("t1")]))), "a");
});

/** A server with one list and a sync with timers that the test runs. */
function setup (start) {
	const s = {list: start, down: false, sent: 0, states: [], shown: null, timer: null};
	const save = initiative => (s.list = {...structuredClone(initiative), version: s.list.version + 1});
	s.player = fn => save(fn(s.list));
	s.sync = new InitSync({
		send: async ({initiative, version}) => {
			s.sent++;
			if (s.down) throw Object.assign(new Error("down"), {status: 0});
			if (version !== s.list.version) return {initiative: structuredClone(s.list), stale: true};
			return {initiative: structuredClone(save(initiative))};
		},
		onShow: x => (s.shown = x), onState: x => s.states.push(x), setTimer: fn => (s.timer = fn), clearTimer: () => (s.timer = null),
	});
	s.run = async () => {
		for (let i = 0; s.timer && i < 10; i++) {
			const fn = s.timer;
			s.timer = null;
			await fn();
			if (s.down) return;
		}
		assert.equal(s.timer, null, "the sync comes to rest");
	};
	s.sync.receive(structuredClone(start));
	return s;
}

test("sync: a change that lost against a player goes on top of it", async () => {
	const s = setup(list(c("a"), c("b")));
	s.sync.change(i => setInits(i, {a: 12}));
	s.player(i => setInits(i, {b: 19}));
	await s.run();
	assert.equal(show(s.list), "a:12 b:19");
	assert.equal(show(s.shown), "a:12 b:19");
	assert.equal(s.sent, 2);
});

test("sync: the live event of the own save does not send it again", async () => {
	const s = setup(list(c("a")));
	s.sync.change(i => setInits(i, {a: 12}));
	const send = s.sync.send;
	s.sync.send = async body => {
		const res = await send(body);
		s.sync.receive(structuredClone(s.list));
		return res;
	};
	await s.run();
	assert.deepEqual([s.sent, show(s.shown), s.states.at(-1)], [1, "a:12", "saved"]);
});

/** A sync whose save is on its way: `between()` runs after the server has the list and before the answer arrives. */
function setupSlow (start, between) {
	const s = setup(start);
	const {send} = s.sync;
	s.sync.send = async body => {
		s.sync.send = send;
		const res = await send(body);
		between(s);
		return res;
	};
	return s;
}
const liveEvent = s => s.sync.receive(structuredClone(s.list));

test("sync: the end of a fight counts when its start is still on the way to the server", async () => {
	const s = setupSlow(list({...c("anna"), kind: "pc"}), now => {
		now.sync.change(endFight);
		liveEvent(now);
	});
	s.sync.change(i => startFight(addCombatants(i, [c("brute", 5)])));
	await s.run();
	assert.deepEqual([show(s.list), s.list.started, show(s.shown)], ["anna:-", false, "anna:-"]);
});

test("sync: a combatant that leaves while its save is on the way does not come back", async () => {
	const s = setupSlow(list(c("a")), now => {
		now.sync.change(i => removeCombatant(i, "b"));
		liveEvent(now);
	});
	s.sync.change(i => addCombatants(i, [c("b")]));
	await s.run();
	assert.deepEqual([show(s.list), show(s.shown)], ["a:-", "a:-"]);
});

test("sync: the value of a player that arrives during a save counts after it", async () => {
	const s = setupSlow(list(c("a"), c("b")), now => {
		liveEvent(now);
		now.player(i => setInits(i, {b: 19}));
		liveEvent(now);
	});
	s.sync.change(i => setInits(i, {a: 12}));
	await s.run();
	assert.deepEqual([show(s.list), show(s.shown), s.sent], ["a:12 b:19", "a:12 b:19", 1]);
	assert.equal(s.shown.version, s.list.version);
});

test("sync: a list that arrives during a save without an answer counts too", async () => {
	const s = setup(list(c("a"), c("b")));
	s.sync.send = async () => {
		s.player(i => setInits(i, {b: 19}));
		liveEvent(s);
		s.down = true;
		throw Object.assign(new Error("down"), {status: 0});
	};
	s.sync.change(i => setInits(i, {a: 12}));
	await s.run();
	assert.deepEqual([show(s.shown), s.states.at(-1)], ["a:12 b:19", "offline"]);
});

test("sync: a change during a save is sent after it", async () => {
	const s = setup(list(c("a"), c("b")));
	s.sync.change(i => setInits(i, {a: 12}));
	const running = s.sync.flush();
	s.sync.change(i => setInits(i, {b: 3}));
	await running;
	await s.run();
	assert.equal(show(s.list), "a:12 b:3");
});

test("sync: without a connection the list goes on and is sent later", async () => {
	const s = setup(list(c("a"), c("b")));
	s.down = true;
	s.sync.change(i => setInits(i, {a: 12, b: 4}));
	await s.run();
	s.sync.change(startFight);
	await s.run();
	assert.equal(s.states.at(-1), "offline");
	assert.equal(show(s.shown), "a:12 b:4");
	assert.equal(show(s.list), "a:- b:-");
	s.down = false;
	await s.run();
	assert.deepEqual([show(s.list), s.list.started, s.states.at(-1)], ["a:12 b:4", true, "saved"]);
});

test("sync: one save at a time, and the list shows what the server made of it", async () => {
	const s = setup(list(c("a"), c("b")));
	s.sync.change(i => setInits(i, {a: 12}));
	const running = s.sync.flush();
	s.sync.change(i => setInits(i, {b: 3}));
	await s.sync.flush();
	assert.equal(s.sent, 1, "the second save waits for the first one");
	await running;
	await s.run();
	assert.deepEqual([s.sent, show(s.list)], [2, "a:12 b:3"]);
	assert.equal(s.shown.version, s.list.version, "the page has the version of the server");
});

test("the turn after combatants were left out", () => {
	const [a, b, d] = [c("a"), c("b"), c("d")];
	const at = (list, index) => list.filter(Boolean)[turnWithout(list, index)]?.id;
	assert.deepEqual([at([null, b, d], 1), at([null, b, d], 2), at([null, b, d], 0)], ["b", "d", "b"], "one before the turn, or at its turn");
	assert.deepEqual([at([a, b, null], 2), at([a, null, d], 0), at([a, b, d], 99), at([a, b, d], "x"), at([null], 0)], ["a", "a", "a", "a", undefined]);
});
