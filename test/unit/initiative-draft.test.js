// A change of the initiative that waits for the connection: it stays when the DM leaves the page, and it does not
// overwrite a newer value of the server without a question.
import {test} from "node:test";
import assert from "node:assert/strict";
import {InitSync} from "../../client/src/lib/init-sync.js";
import {initDraft} from "../../client/src/lib/init-draft.js";
import {clashOf} from "../../shared/initiative-clash.js";
import {addCombatants, addWaiting, endFight, joinWaiting, moveCombatant, newSidekick, removeCombatant, setInits, startFight, stepTurn} from "../../shared/initiative.js";

const c = (id, init = null, extra = {}) => ({id, kind: "npc", name: id.toUpperCase(), init, initBonus: 0, conditions: [], hidden: false, note: null, hpMax: 20, hp: 20, ac: 12, monsterKey: null, token: null, ...extra});
const list = (...combatants) => ({round: 1, turn: 0, started: false, version: 1, combatants});
const fight = () => startFight(list(c("a", 9), c("b", 5), c("d", 2)));
const hp = (id, n) => i => ({...i, combatants: i.combatants.map(x => (x.id === id ? {...x, hp: n} : x))});
const show = i => i.combatants.map(x => `${x.id}:${x.hp}`).join(" ");

function memory () {
	const map = new Map();
	return {map, getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: k => map.delete(k)};
}

/** A server with one list. `open()` is a visit of the page of the DM in one browser tab. */
function setup (start) {
	const s = {server: start, down: false, sent: 0, storage: memory()};
	s.other = fn => (s.server = {...structuredClone(fn(s.server)), version: s.server.version + 1});
	s.open = ({user = "dm", party = "p1"} = {}) => {
		const page = {shown: null, clash: null, state: "saved", timer: null};
		const kept = initDraft(user, party, s.storage);
		page.sync = new InitSync({
			send: async ({initiative, version}) => {
				s.sent++;
				if (s.gate) await s.gate;
				if (s.down) throw Object.assign(new Error("down"), {status: 0});
				if (version !== s.server.version) return {initiative: structuredClone(s.server), stale: true};
				s.other(() => initiative);
				if (s.lost) throw Object.assign(new Error("lost"), {status: 0});
				return {initiative: structuredClone(s.server)};
			},
			onShow: x => (page.shown = x), keep: kept.keep, onClash: x => (page.clash = x), onState: x => (page.state = x), setTimer: fn => (page.timer = fn), clearTimer: () => (page.timer = null),
		});
		const draft = kept.read();
		if (draft) page.sync.resume(draft);
		page.load = () => page.sync.receive(structuredClone(s.server));
		page.run = async () => {
			for (let i = 0; page.timer && i < 10; i++) {
				const fn = page.timer;
				page.timer = null;
				await fn();
				if (s.down) return;
			}
			assert.equal(page.timer, null, "the sync comes to rest");
		};
		if (!s.down) page.load();
		return page;
	};
	return s;
}

test("a change without a connection is still there after the DM comes back, and it goes to the server", async () => {
	const s = setup(fight());
	const first = s.open();
	s.down = true;
	first.sync.change(hp("a", 13));
	await first.run();
	assert.equal(await first.sync.finish(50), false, "the page asks");
	await first.sync.close();
	const again = s.open();
	assert.equal(show(again.shown), "a:13 b:20 d:20", "it shows at once, also without a connection");
	await again.run();
	assert.equal(again.state, "offline");
	again.sync.change(hp("b", 1));
	s.down = false;
	s.other(hp("d", 4));
	again.load();
	await again.run();
	assert.deepEqual([show(s.server), again.clash, again.state], ["a:13 b:1 d:4", null, "saved"]);
	assert.equal(s.storage.map.size, 0, "nothing is left in the browser");
	assert.equal(await again.sync.finish(50), true);
});

test("with a connection, leaving the page saves and does not ask", async () => {
	const s = setup(fight());
	const page = s.open();
	assert.equal(await page.sync.finish(50), true);
	assert.equal(s.sent, 0);
	page.sync.change(hp("a", 13));
	assert.equal(await page.sync.finish(50), true);
	assert.equal(show(s.server), "a:13 b:20 d:20");
	s.gate = new Promise(done => (s.pass = done));
	page.sync.change(hp("a", 12));
	assert.equal(await page.sync.finish(20), false, "a slow server counts like none");
	s.pass();
	await page.sync.running;
	assert.equal(page.sync.dirty, false);
});

test("the server has a newer value: nothing goes out until the DM chooses", async () => {
	for (const [own, result] of [[true, "a:13 b:20 d:9"], [false, "a:3 b:20 d:20"]]) {
		const s = setup(fight());
		const page = s.open();
		s.down = true;
		page.sync.change(hp("a", 13));
		page.sync.change(hp("d", 9));
		await page.run();
		s.down = false;
		s.other(hp("a", 5));
		page.load();
		assert.deepEqual([page.clash, page.state], [{names: ["A"], turn: false, order: false}, "saving"]);
		await page.run();
		assert.equal(show(page.shown), "a:13 b:20 d:9");
		s.other(hp("a", 3));
		page.load();
		assert.equal(await page.sync.finish(50), false);
		assert.equal(show(s.server), "a:3 b:20 d:20");
		page.sync.choose(own);
		assert.equal(page.clash, null);
		await page.run();
		assert.deepEqual([show(s.server), show(page.shown), page.sync.dirty, page.state], [result, result, false, "saved"]);
		assert.equal(s.storage.map.size, 0);
	}
});

test("after the DM threw the own changes away, the undo has only the steps from before", async () => {
	const s = setup(fight());
	const page = s.open();
	page.sync.change(hp("b", 8), "b: 12 damage");
	await page.run();
	s.down = true;
	page.sync.change(i => removeCombatant(i, "a"), "remove a");
	await page.run();
	s.down = false;
	s.other(hp("a", 3));
	page.load();
	assert.deepEqual(page.clash.names, ["A"]);
	assert.equal(page.sync.lastStep, "remove a");
	page.sync.choose(false);
	assert.equal(page.sync.lastStep, "b: 12 damage");
	await page.sync.undo();
	await page.run();
	assert.equal(show(s.server), "a:3 b:20 d:20");
});

test("a list that the server refuses takes its steps with it", async () => {
	const s = setup(fight());
	const page = s.open();
	page.sync.change(hp("b", 8), "b: 12 damage");
	await page.run();
	page.sync.send = async () => {
		throw Object.assign(new Error("invalid"), {status: 400});
	};
	page.sync.change(hp("a", 1), "a: 19 damage");
	await page.run();
	assert.deepEqual([show(page.shown), page.sync.lastStep], ["a:20 b:8 d:20", "b: 12 damage"]);
});

test("the question comes again after the DM left the page without an answer, and ends when the server has the same value", async () => {
	const s = setup(fight());
	const first = s.open();
	s.down = true;
	first.sync.change(i => stepTurn(i, 1));
	await first.run();
	await first.sync.close();
	s.down = false;
	s.other(i => stepTurn(stepTurn(i, 1), 1));
	const again = s.open();
	assert.deepEqual(again.clash, {names: [], turn: true, order: false});
	await again.sync.close();
	const third = s.open();
	assert.ok(third.clash);
	s.other(i => stepTurn(i, -1));
	third.load();
	await third.run();
	assert.deepEqual([third.clash, third.shown.turn, third.sync.dirty], [null, 1, false]);
});

test("an answer that got lost is no change of somebody else", async () => {
	const s = setup(fight());
	const page = s.open();
	s.lost = true;
	page.sync.change(hp("a", 13));
	await page.sync.flush();
	s.lost = false;
	page.sync.change(hp("a", 11));
	page.load();
	await page.run();
	assert.deepEqual([page.clash, show(s.server)], [null, "a:11 b:20 d:20"]);
});

test("a save that ends after the page closed leaves the changes of the next visit alone", async () => {
	const s = setup(fight());
	const first = s.open();
	s.gate = new Promise(done => (s.pass = done));
	first.sync.change(hp("a", 13));
	const closing = first.sync.close();
	const again = s.open();
	assert.equal(show(again.shown), "a:13 b:20 d:20");
	again.sync.change(hp("b", 2));
	s.pass();
	await closing;
	assert.equal(s.storage.map.size, 1);
	await again.run();
	assert.deepEqual([show(s.server), again.clash, s.storage.map.size], ["a:13 b:2 d:20", null, 0]);
});

test("the kept change belongs to one user and one party, and a damaged one does not count", () => {
	const storage = memory();
	const base = {...addWaiting(fight(), [{...c("w"), arrives: 2, told: true}]), removed: [{id: "x", name: "X", hidden: false, defeated: true}], usedNames: ["X"]};
	const mine = hp("a", 13)(base);
	initDraft("dm", "p1", storage).keep({base, mine});
	const read = (user = "dm", party = "p1") => initDraft(user, party, storage).read();
	assert.deepEqual(read(), {base, mine});
	assert.equal(read("somebody"), null);
	assert.equal(read("dm", "p2"), null);
	const [key, good] = [...storage.map][0];
	const change = fn => {
		const saved = JSON.parse(good);
		fn(saved.mine, saved);
		storage.setItem(key, JSON.stringify(saved));
		return read();
	};
	for (const bad of [
		m => (m.combatants = {}), m => (m.combatants = Array(61).fill(m.combatants[0])), m => m.combatants.push(null), m => (m.combatants[0].name = {}), m => (m.combatants[0].conditions = [{}]), m => (m.combatants[0].id = "<b>"),
		m => (m.combatants[0].kind = "x"), m => (m.combatants[0].hp = "13"), m => (m.combatants[0].init = 1e9), m => (m.round = 0), m => (m.turn = -1), m => (m.waiting = 5), m => (m.waiting[0].arrives = "2"), m => (m.removed[0].name = 1), m => (m.version = "1"), m => (m.usedNames = [{}]), m => (m.usedNames = "X"), (m, all) => delete all.base,
	]) assert.equal(change(bad), null, bad.toString());
	const odd = change(m => Object.assign(m.combatants[0], {token: "https://bad.example/x.png", extra: {a: 1}}));
	assert.equal(odd.mine.combatants[0].token, null);
	assert.ok(!("extra" in odd.mine.combatants[0]));
	storage.setItem(key, "{");
	assert.equal(read(), null);
	const none = {getItem () { throw new Error("no storage"); }, setItem () { throw new Error("no storage"); }};
	initDraft("dm", "p1", none).keep({base, mine});
	assert.equal(initDraft("dm", "p1", none).read(), null);
});

test("a sidekick in a kept change has the hit points of its card, and is in the list once", async () => {
	const card = {id: "npc00001", name: "Tib", playersName: null, token: null, ac: 13, hp: 9, hpMax: 9, init: 2};
	const tib = id => ({...newSidekick(card, () => id), init: 4});
	const s = setup(fight());
	const first = s.open();
	s.down = true;
	first.sync.change(i => addCombatants(i, [tib("mine")]));
	first.sync.change(hp("a", 1));
	await first.run();
	await first.sync.close();
	s.down = false;
	s.other(i => hp("theirs", 3)(addCombatants(i, [tib("theirs")])));
	const again = s.open();
	await again.run();
	assert.equal(again.clash, null, "a new hit point value on the card is no clash");
	assert.deepEqual([show(s.server), show(again.shown)], ["a:1 b:20 theirs:3 d:20", "a:1 b:20 theirs:3 d:20"]);
	// The card changes while the list waits.
	s.down = true;
	again.sync.change(hp("b", 7));
	await again.run();
	s.down = false;
	s.other(hp("theirs", 2));
	again.load();
	await again.run();
	assert.deepEqual([show(s.server), again.clash], ["a:1 b:7 theirs:2 d:20", null]);
});

test("what counts as the same value on both sides", () => {
	const base = addWaiting(fight(), [{...c("w"), arrives: 3}]);
	const clash = (mine, theirs) => clashOf(base, mine(base), theirs(base));
	assert.equal(clash(hp("a", 1), hp("b", 1)), null);
	assert.equal(clash(hp("a", 1), hp("a", 1)), null);
	assert.deepEqual(clash(i => setInits(i, {b: 1}), i => setInits(i, {b: 12})).names, ["B"]);
	assert.equal(clash(i => setInits(i, {b: 1}), i => setInits(i, {d: 12})), null, "a new value moves a row, and that is no change of the order");
	assert.equal(clash(i => moveCombatant(i, "a", 1), i => moveCombatant(i, "b", 1)).order, true);
	assert.deepEqual(clash(i => removeCombatant(i, "b"), hp("b", 3)).names, ["B"], "the own list would remove what somebody changed");
	assert.equal(clash(hp("b", 3), i => removeCombatant(i, "b")), null, "what the server removed stays removed");
	assert.deepEqual(clash(endFight, i => joinWaiting(i, ["w"])).names, ["W"]);
	assert.equal(clash(endFight, i => stepTurn(i, 1)).turn, true);
	assert.equal(clash(i => stepTurn(i, 1), i => addCombatants(i, [c("new", 15)])), null);
});
