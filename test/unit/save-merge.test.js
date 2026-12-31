import {test} from "node:test";
import assert from "node:assert/strict";
import {newCharacter, validateCharacter} from "../../shared/character.js";
import en from "../../client/src/i18n/en.js";
import {FIELD_GROUPS, KEEP_MS, FieldError, applyFields, diffFields, mergeChanges, parseChanges, sameValue, stampChanges} from "../../shared/character-fields.js";
import {SaveQueue} from "../../client/src/lib/save-queue.js";

const NOW = 1.8e12;
const item = (id, extra = {}) => ({id, ref: `${id}|tst`, qty: 1, equipped: false, attuned: false, notes: null, ...extra});
const hero = (extra = {}) => validateCharacter({...newCharacter({name: "Hero"}), ...extra});
const withState = (data, state) => ({...data, state: {...data.state, ...state}});
const change = (field, old, value, age = 0) => ({field, old, value, age});
const merge = (doc, changes, now = NOW, sender = "me") => mergeChanges(doc, changes, {now, sender});

test("fields: the changes of a document give the new document again", () => {
	const a = hero({
		inventory: [item("a"), item("b"), item("c")], choices: {"L1:x": "one", "L1:y": ["p"]}, pools: {"spells:wizard|tst:known": ["bolt|tst"]},
		journal: [{id: "j1", date: "", title: "One", text: ""}], currency: {cp: 0, sp: 0, ep: 0, gp: 5, pp: 0},
		favorites: ["skill:stealth"], effects: [{id: "bless", name: "Bless", until: null, changes: [{target: "save", dice: "1d4"}]}],
	});
	let b = {...a, name: "New", inventory: [a.inventory[2], {...a.inventory[0], qty: 3}, item("d")], choices: {"L1:y": ["p", "q"], constructorX: 1}, currency: {...a.currency, gp: 7}, journal: [], favorites: ["skill:arcana", "skill:stealth"], effects: undefined, portrait: "data:image/png;base64,AA=="};
	b = withState(b, {hp: {current: 3, temp: 0}, slotsUsed: [1, 0, 0, 0, 0, 0, 0, 0, 0], conditions: ["poisoned|tst"], resourcesUsed: {rage: 1}, exhaustion: 2, wildShape: {form: "wolf|tst", name: "Wolf", hp: 1, hpMax: 2, pool: true}});
	const changes = diffFields(a, b);
	assert.ok(changes.some(c => c.field === "order:inventory"));
	assert.ok(!changes.some(c => c.field === "inventory/c" || c.field === "state.hp.temp" || c.field === "currency/cp"), "only what changed");
	assert.deepEqual(validateCharacter(applyFields(a, changes)), validateCharacter({...b, favorites: ["skill:stealth", "skill:arcana"]}));
	assert.deepEqual(diffFields(a, a), []);
	assert.deepEqual(diffFields(a, structuredClone(a)), []);
	// Every field that a full document has must be in the list of fields. Without it, a change would never be saved.
	const names = new Set(changes.map(c => c.field.split("/")[0]));
	for (const g of ["name", "portrait", "choices", "currency", "journal", "favorites", "effects", "state.conditions", "state.wildShape"]) assert.ok(names.has(g), g);
});

test("fields: every property of a character belongs to a field", () => {
	const full = {...newCharacter({name: "A"}), copiedSpells: {"wizard|tst": ["bolt|tst"]}, startingGear: {ids: ["a"], cp: 1}, actionList: {hidden: ["x"], added: []}, favorites: ["skill:arcana"], effects: [{id: "e", name: "E", until: null, changes: [{target: "ac", value: 1}]}]};
	const other = {
		...full, name: "B", ruleset: "2014", sourcePolicy: {mode: "whitelist", list: ["TST"]}, abilities: {method: "manual", base: {str: 1}}, species: {key: "a|tst"}, background: {key: "b|tst"}, levels: [{class: "x|tst", hp: null}],
		subclasses: {a: "b"}, choices: {a: 1}, pools: {a: ["b"]}, copiedSpells: {}, inventory: [item("a")], currency: {gp: 1}, startingGear: null, customModifiers: [{id: "m"}], customResources: [{id: "r"}], companions: [{id: "c"}], details: {age: "1"}, journal: [{id: "j"}], portrait: "x", crest: {figure: "owl"}, avatar: {hat: "crown"}, picture: "crest", actionList: null, criticalRule: "double", favorites: [], effects: [],
		state: {hp: {current: 1, temp: 2}, deathSaves: {success: 1, fail: 0}, hitDiceUsed: {d6: 1}, slotsUsed: [1], pactUsed: 1, resourcesUsed: {a: 1}, conditions: ["c"], exhaustion: 1, concentration: "s", concentrationChecks: [{id: "q"}], inspiration: true, activeEffects: ["e"], companionHp: {c: {}}, wildShape: {form: "f"}},
	};
	const groups = new Set(diffFields(full, other).map(c => c.field.split("/")[0]));
	for (const k of Object.keys(validateCharacter(full))) if (!["schema", "state"].includes(k)) assert.ok(groups.has(k), k);
	for (const k of Object.keys(validateCharacter(full).state)) assert.ok([...groups].some(g => g === `state.${k}` || g.startsWith(`state.${k}.`)), `state.${k}`);
});

test("fields: each group has a name for the player", () => {
	for (const g of FIELD_GROUPS) assert.ok(`conflict.field.${g}` in en, g);
});

test("merge: different fields of two writers both stay", () => {
	const doc = {data: hero({currency: {gp: 1}}), times: {}};
	const one = merge(doc, [change("journal/j1", null, {id: "j1", date: "", title: "T", text: ""})], NOW, "player");
	const two = merge(one, [change("state.hp.current", null, 4)], NOW + 5, "dm");
	assert.equal(two.data.journal.length, 1);
	assert.equal(two.data.state.hp.current, 4);
	assert.deepEqual([one.notices, two.notices], [[], []]);
});

test("merge: the newer value wins in each order of arrival", () => {
	const doc = {data: withState(hero(), {hp: {current: 20, temp: 0}}), times: {}};
	const early = change("state.hp.current", 20, 13, 5000);
	const late = change("state.hp.current", 20, 15, 1000);
	const inOrder = merge(merge(doc, [early], NOW, "a"), [late], NOW, "b");
	assert.equal(inOrder.data.state.hp.current, 15);
	assert.deepEqual(inOrder.notices, [{field: "state.hp.current", kept: false, lost: 13, value: 15}]);
	const swapped = merge(merge(doc, [late], NOW, "b"), [early], NOW, "a");
	assert.equal(swapped.data.state.hp.current, 15);
	assert.deepEqual(swapped.notices, [{field: "state.hp.current", kept: true, lost: 13, value: 15}]);
	assert.deepEqual(swapped.taken, []);
});

test("merge: the same value twice counts once, and a second send changes nothing", () => {
	const doc = {data: withState(hero(), {hp: {current: 20, temp: 0}}), times: {}};
	const first = merge(doc, [change("state.hp.current", 20, 13, 100)], NOW, "a");
	for (const sender of ["a", "b"]) {
		const again = merge(first, [change("state.hp.current", 20, 13, 100)], NOW + 9000, sender);
		assert.equal(again.data, first.data);
		assert.deepEqual([again.taken, again.notices, again.times], [[], [], first.times]);
	}
	// The answer to the first save got lost, and the player changed the value again. That is not a conflict.
	const next = merge(first, [change("state.hp.current", 20, 9, 200)], NOW + 100, "a");
	assert.equal(next.data.state.hp.current, 9);
	assert.deepEqual(next.notices, []);
});

test("merge: a late change does not bring back a deleted entry, a newer one does", () => {
	const doc = {data: hero({inventory: [item("a"), item("b")]}), times: {}};
	const gone = merge(doc, [change("inventory/a", item("a"), null)], NOW, "a");
	assert.deepEqual(gone.data.inventory.map(i => i.id), ["b"]);
	const late = merge(gone, [change("inventory/a", item("a"), item("a", {qty: 5}), 60000)], NOW + 1000, "b");
	assert.deepEqual(late.data.inventory.map(i => i.id), ["b"]);
	assert.equal(late.notices[0].kept, true);
	const newer = merge(gone, [change("inventory/a", item("a"), item("a", {qty: 5}), 10)], NOW + 1000, "b");
	assert.deepEqual(newer.data.inventory.map(i => i.id), ["b", "a"]);
	assert.equal(newer.notices[0].kept, false);
});

test("merge: a change from the treasury has a time, and an entry without a time gives way", () => {
	const before = hero({currency: {gp: 10}});
	const after = {...before, currency: {...before.currency, gp: 35}};
	const doc = {data: after, times: stampChanges({}, before, after, {now: NOW})};
	assert.deepEqual(Object.keys(doc.times), ["currency/gp"]);
	const late = merge(doc, [change("currency/gp", 10, 8, 3000)], NOW + 1000);
	assert.equal(late.data.currency.gp, 35);
	const newer = merge(doc, [change("currency/gp", 10, 8, 10)], NOW + 1000);
	assert.equal(newer.data.currency.gp, 8);
	assert.deepEqual(newer.notices, [{field: "currency/gp", kept: false, lost: 35, value: 8}]);
	// After the time limit, the server cannot compare any more. It keeps a value that the sender did not know.
	const old = {data: after, times: {}};
	assert.equal(merge(old, [change("currency/gp", 10, 8, KEEP_MS + 1)]).data.currency.gp, 35);
	assert.equal(merge(old, [change("currency/gp", 35, 8, KEEP_MS + 1)]).data.currency.gp, 8);
	assert.deepEqual(stampChanges({x: [NOW - KEEP_MS - 1, null]}, before, before, {now: NOW}), {});
});

test("merge: the order of a list keeps the new entries of others", () => {
	const doc = {data: hero({inventory: [item("a"), item("b"), item("c")]}), times: {}};
	const added = merge(doc, [change("inventory/n", null, item("n"))], NOW, "dm");
	const moved = {...doc.data, inventory: [item("c"), item("a"), item("b")]};
	const res = merge(added, diffFields(doc.data, moved).map(c => ({...c, age: 0})), NOW + 1, "me");
	assert.deepEqual(res.data.inventory.map(i => i.id), ["c", "n", "a", "b"]);
	assert.deepEqual(res.notices, []);
});

test("changes of a request: only known fields with a real age", () => {
	const ok = change("currency/gp", 1, 2);
	assert.deepEqual(parseChanges([ok]), [ok]);
	const bad = [
		null, {}, change("ownerId", 1, 2), change("currency", 1, 2), change("name/x", 1, 2), change("choices/__proto__", 1, 2), change("choices/constructor", 1, 2), change("state.slotsUsed/9", 0, 1), change("inventory/", null, item("a")),
		{...ok, age: -1}, {...ok, age: "5"}, {...ok, age: NaN}, change("inventory/a", null, item("b")), change("inventory/a", null, "text"), change("state.conditions/x", null, "x"), change("order:inventory", [], [1]), change("order:state.conditions", [], []),
	];
	for (const c of bad) assert.throws(() => parseChanges([c]), FieldError, JSON.stringify(c));
	assert.throws(() => parseChanges("x"), FieldError);
	assert.throws(() => parseChanges([ok, ok]), FieldError, "one change for each field");
	assert.ok(sameValue({a: 1, b: null, c: false}, {a: 1}));
	assert.ok(!sameValue(0, null));
	assert.ok(!sameValue({a: [1, 2]}, {a: [2, 1]}));
});

// --- The queue of the client, with a server in memory

function setup (data) {
	const server = {data, version: 1, times: {}, log: []};
	const clock = {now: 0};
	const screen = {data, notices: [], errors: []};
	let gate = null; // {promise, fail}: what the next request waits for
	const send = async body => {
		const g = gate;
		gate = null;
		if (g) await g.promise;
		if (g?.fail === "before") throw Object.assign(new Error("offline"), {status: 0});
		const before = server.version;
		const res = mergeChanges(server, parseChanges(JSON.parse(JSON.stringify(body.changes))), {now: NOW + clock.now, sender: body.sender});
		if (res.taken.length) Object.assign(server, {data: res.data, times: res.times, version: server.version + 1});
		server.log.push(body);
		if (g?.fail === "after") throw Object.assign(new Error("offline"), {status: 0});
		return {version: server.version, notices: res.notices, ...(before !== body.version || res.refused ? {data: server.data} : {})};
	};
	const timers = new Map();
	let id = 0;
	const queue = new SaveQueue(send, {now: () => clock.now, sender: "client01", setTimer: fn => (timers.set(++id, fn), id), clearTimer: t => timers.delete(t)});
	queue.version = 1;
	queue.listener = {
		onAnswer: r => {
			screen.notices.push(...r.notices);
			if (r.data) screen.data = queue.overlay(r.data);
		},
		onError: e => screen.errors.push(e.status),
	};
	const edit = next => {
		queue.add(diffFields(screen.data, next));
		screen.data = next;
	};
	const hold = fail => {
		let open;
		gate = {promise: new Promise(r => (open = r)), fail};
		return () => open();
	};
	const treasury = next => {
		server.times = stampChanges(server.times, server.data, next, {now: NOW + clock.now});
		server.data = next;
		server.version++;
	};
	const load = () => {
		if (queue.loaded(server.version, queue.answers)) screen.data = queue.overlay(server.data);
	};
	return {server, clock, screen, queue, edit, hold, treasury, load, timers};
}
const entry = {id: "j1", date: "", title: "Note", text: ""};

test("queue: a load while a change waits keeps both changes", async () => {
	const s = setup(hero({currency: {gp: 10}}));
	s.edit({...s.screen.data, journal: [entry]});
	s.clock.now += 300;
	s.treasury({...s.server.data, currency: {...s.server.data.currency, gp: 35}});
	s.load();
	assert.deepEqual([s.screen.data.currency.gp, s.screen.data.journal.length], [35, 1], "the screen shows both");
	await s.queue.flush();
	assert.deepEqual([s.server.data.currency.gp, s.server.data.journal.length], [35, 1]);
	assert.deepEqual(s.screen.notices, []);
	assert.deepEqual(s.server.log[0].changes.map(c => [c.field, c.age]), [["journal/j1", 300]]);
});

test("queue: without a load, the answer brings the changes of others", async () => {
	const s = setup(hero({currency: {gp: 10}}));
	s.treasury({...s.server.data, currency: {...s.server.data.currency, gp: 35}});
	s.edit({...s.screen.data, journal: [entry]});
	await s.queue.flush();
	assert.deepEqual([s.screen.data.currency.gp, s.screen.data.journal.length], [35, 1]);
});

for (const fail of ["before", "after"]) {
	test(`queue: a failed save and a change of the play state while it ran (lost ${fail} the server)`, async () => {
		const s = setup(hero({inventory: [item("a")]}));
		s.edit({...s.screen.data, inventory: [item("a", {qty: 4})]});
		const open = s.hold(fail);
		const first = s.queue.flush();
		s.edit(withState(s.screen.data, {hp: {current: 7, temp: 0}}));
		s.edit({...s.screen.data, inventory: [item("a", {qty: 5})]});
		const second = s.queue.flush(); // the pause of the second change ends while the first save runs
		open();
		await Promise.all([first, second]);
		assert.equal(s.queue.unsaved, true);
		assert.equal(s.timers.size, 1, "the queue tries again");
		assert.deepEqual(s.queue.waiting.get("inventory/a").old, item("a"), "the first old value");
		await s.queue.flush();
		assert.deepEqual([s.server.data.inventory[0].qty, s.server.data.state.hp.current], [5, 7]);
		assert.equal(s.queue.unsaved, false);
		assert.equal(s.queue.waiting.size + s.queue.running.size, 0);
		assert.deepEqual(s.screen.notices, []);
	});
}

test("queue: a change that waited offline does not overwrite a newer one", async () => {
	const s = setup(withState(hero(), {hp: {current: 20, temp: 0}}));
	s.edit(withState(s.screen.data, {hp: {current: 13, temp: 0}}));
	s.hold("before")();
	await s.queue.flush();
	s.clock.now += 3600e3;
	s.treasury(withState(s.server.data, {hp: {current: 5, temp: 0}}));
	s.clock.now += 60e3;
	await s.queue.flush();
	assert.equal(s.server.data.state.hp.current, 5);
	assert.equal(s.screen.data.state.hp.current, 5, "the screen shows what the server has");
	assert.deepEqual(s.screen.notices.map(n => [n.kept, n.lost, n.value]), [[true, 13, 5]]);
});

test("queue: the screen shows the kept value, also when it knew the newest version", async () => {
	const s = setup(withState(hero(), {hp: {current: 20, temp: 0}}));
	s.edit(withState(s.screen.data, {hp: {current: 13, temp: 0}}));
	s.clock.now += 100;
	s.treasury(withState(s.server.data, {hp: {current: 5, temp: 0}}));
	s.load();
	assert.equal(s.screen.data.state.hp.current, 13, "the own change is still open");
	s.clock.now += 100;
	await s.queue.flush();
	assert.equal(s.screen.data.state.hp.current, 5);
});

test("queue: a refused value waits for its correction, a lost right ends the queue", async () => {
	const s = setup(hero());
	const real = s.queue.send;
	s.queue.send = async () => { throw Object.assign(new Error("bad"), {status: 400}); };
	s.edit({...s.screen.data, name: "Too long"});
	await s.queue.flush();
	assert.deepEqual([s.queue.waiting.size, s.queue.unsaved, s.timers.size, s.screen.errors], [1, true, 0, [400]]);
	s.queue.send = real;
	s.edit({...s.screen.data, name: "Short"});
	await s.queue.flush();
	assert.equal(s.server.data.name, "Short");
	s.queue.send = async () => { throw Object.assign(new Error("no"), {status: 403}); };
	s.edit({...s.screen.data, name: "Other"});
	await s.queue.flush();
	assert.equal(s.queue.waiting.size + s.queue.running.size, 0);
	assert.equal(s.queue.unsaved, false);
});

test("queue: an older answer does not replace a newer document", async () => {
	const s = setup(hero());
	const open = s.hold();
	s.treasury({...s.server.data, name: "First"}); // the server is ahead, so the answer has the document
	s.edit({...s.screen.data, journal: [entry]});
	const run = s.queue.flush();
	const real = s.queue.listener.onAnswer;
	s.queue.listener.onAnswer = r => {
		assert.equal(r.data, undefined);
		real(r);
	};
	s.server.version = 9;
	s.load();
	s.server.version = 3;
	open();
	await run;
	assert.equal(s.queue.version, 9);
	assert.equal(s.queue.loaded(8, 0), false, "a load that started before the answer is old");
});

test("queue: a request with only the summary goes out again after a short error", async () => {
	const s = setup(hero());
	s.queue.summary = {level: 3};
	s.queue.summaryDue = true;
	const open = s.hold("before");
	const first = s.queue.flush();
	open();
	await first;
	assert.deepEqual([s.queue.unsaved, s.queue.summaryDue, s.timers.size], [true, true, 1], "the next try is planned");
	await s.queue.flush();
	assert.deepEqual([s.queue.unsaved, s.queue.summaryDue], [false, false]);
	assert.deepEqual([s.server.log.at(-1).summary, s.server.log.at(-1).changes], [{level: 3}, []]);
});
