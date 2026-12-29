// The direct connection of the static edition when one side does not follow the rules, or when both sides changed the
// same things while they were apart.
import {test} from "node:test";
import assert from "node:assert/strict";
import {newCharacter} from "../../shared/character.js";
import {readAccess, readAnswer, readCharacter, readEvent, readVersion} from "../../client/src/backend/static/answers.js";
import {Budget, Channel} from "../../client/src/backend/static/channel.js";
import {addCounts} from "../../client/src/backend/static/counts.js";
import {FakeNet, change, create, fails, keyOf, load, makeApp, rawClient, table, until} from "../helpers/table-pair.mjs";

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const fake = (id, name) => ({id, data: newCharacter({name}), summary: null});
const setCoins = (app, id, gp) => change(app, id, d => ({...d, currency: {...d.currency, gp}}));
const coins = async (app, id) => (await load(app, id)).data.currency.gp;
const apart = async ({gm, player, party}) => {
	await gm.api("POST", `/api/local/table/${party.id}`, {open: false});
	await until(() => player.tables.state(party.id) === "offline", "the end of the connection");
};
/** Open the table again and bring both sides together without the pause of the next try. */
const together = async ({gm, player, party}) => {
	await gm.api("POST", `/api/local/table/${party.id}`, {open: true});
	await until(() => player.tables.state(party.id) === "online", "the connection", 9000);
};

test("a removed player does not come back on the open line, nor with the old key", async t => {
	const {net, gm, player, party, base, hero} = await table(t);
	const {code, user, key} = keyOf(player);
	const evil = await rawClient(net, code, {mode: "player", user, key});
	let answer = null;
	evil.onGone = async () => (answer = await evil.ask("POST", "/table/join", {name: "Evil", character: fake("evilchar0001", "Back")}));
	await gm.api("POST", `/api/local/table/${party.id}/renew`);
	await gm.api("POST", `${base}/leave`, {characterId: hero.id});
	await until(() => answer, "the answer");
	assert.equal(answer.status, 403);
	assert.deepEqual((await gm.api("GET", base)).party.members, []);
	await assert.rejects(rawClient(net, code, {mode: "player", user, key}));
});

test("a waiting line with the old invite cannot join after a new link", async t => {
	const {net, gm, party, base, invite} = await table(t);
	const [code, key] = invite.split(".");
	const spare = await rawClient(net, code, {mode: "invite", key});
	await gm.api("POST", `/api/local/table/${party.id}/renew`);
	assert.equal((await spare.ask("POST", "/table/join", {name: "Evil", character: fake("evilchar0002", "Spare")})).status, 403);
	assert.equal((await gm.api("GET", base)).party.members.length, 1);
});

test("idle strangers and many lines of one player leave room for the others", async t => {
	const {net, open, player, invite} = await table(t);
	const {code, user, key} = keyOf(player);
	for (let i = 0; i < 30; i++) await net.transport().connect(code);
	for (let i = 0; i < 12; i++) await rawClient(net, code, {mode: "player", user, key});
	for (let i = 0; i < 12; i++) await rawClient(net, code, {mode: "invite", key: invite.split(".")[1]});
	const late = open();
	const {id} = await create(late, "Sam");
	await late.api("POST", "/api/parties/join", {code: invite, characterId: id});
	assert.equal((await late.api("GET", "/api/parties")).parties.length, 1);
});

test("too many requests get an answer without a look into the database", async t => {
	const {net, gm, player, base} = await table(t);
	const {code, user, key} = keyOf(player);
	const evil = await rawClient(net, code, {mode: "player", user, key});
	let reads = 0;
	const {changes} = gm.db;
	gm.db.changes = (...args) => {
		reads++;
		return changes.apply(gm.db, args);
	};
	const answers = [];
	for (let i = 0; i < 20; i++) answers.push(...await Promise.all(Array.from({length: 20}, () => evil.ask("GET", `${base}/nothing`))));
	assert.ok(answers.filter(a => a.status === 429).length > 200, "most requests are too many");
	assert.ok(reads < 200, `${reads} reads`);
	assert.equal((await player.api("GET", `${base}/log`)).log.length, 0, "the other line of the player still works");
});

test("a message with too many values, or too many characters, ends the line", async () => {
	const [a, b] = new FakeNet().pair();
	const channel = new Channel(b);
	channel.trust(new Budget(8e6, 0));
	const got = [];
	channel.listen(m => got.push(m), () => {});
	const sender = new Channel(a);
	sender.send({list: Array(1000).fill({})});
	await until(() => got.length, "the message");
	assert.equal(got.length, 1);
	sender.send({list: Array(300_000).fill({})});
	await until(() => channel.closed, "the end of the line");
	assert.equal(got.length, 1);

	let clock = 0;
	const budget = new Budget(10, 1, () => clock);
	assert.deepEqual([budget.take(8), budget.take(8)], [true, false]);
	clock = 6000;
	assert.equal(budget.take(8), true);
});

test("coins: both sides change them while they are apart, and nothing gets lost", async t => {
	const all = await table(t);
	const {gm, player, base, hero} = all;
	await gm.api("POST", `${base}/treasury/coins`, {delta: {gp: 40}});
	await apart(all);
	await gm.api("POST", `${base}/treasury/split`, {coins: {gp: 40}, characterIds: [hero.id]});
	await setCoins(player, hero.id, 4);
	await together(all);
	await until(async () => await coins(player, hero.id) === 44, "the coins at the player");
	assert.equal(await coins(gm, hero.id), 44);
});

test("coins and items at the table: the difference counts, also when an answer got lost", () => {
	const data = {currency: {gp: 45}, inventory: [{id: "potion01", ref: "potion|tst", qty: 5}]};
	const potion = qty => ({id: "potion01", ref: "potion|tst", qty});
	const save = (version, changes, synced) => addCounts(data, {version, changes: changes.map(([field, old, value]) => ({field, old, value, age: 1000}))}, synced);
	const values = r => r.changes.map(c => [c.old?.qty ?? c.old, c.value?.qty ?? c.value]);
	const first = save(3, [["currency/gp", 5, 4], ["inventory/potion01", potion(2), potion(1)]]);
	assert.deepEqual(values(first), [[45, 44], [5, 4]]);
	assert.equal(first.moved, true);
	// The table has 44 and 4 now, but the player never heard of it, and spent one more.
	data.currency.gp = 44;
	data.inventory[0].qty = 4;
	assert.deepEqual(values(save(3, [["currency/gp", 5, 3], ["inventory/potion01", potion(2), null]], first.synced)), [[44, 43], [4, 3]]);
	assert.deepEqual(values(save(3, [], first.synced)), [[44, 45], [4, 5]], "the player took the change back");
	assert.deepEqual(values(save(4, [["currency/gp", 44, 43]], first.synced)), [[44, 43]]);
	assert.equal(save(4, [["currency/gp", 44, "x"]]).changes[0].value, "x", "the API refuses a wrong value");
	assert.throws(() => save(4, [["nothing", 1, 2]]));
	for (const version of ["x".repeat(1e6), {}, 1.5, undefined]) {
		const {synced} = save(version, [["currency/gp", 5, 4]]);
		assert.equal(synced.base, null);
		assert.deepEqual(values(save(version, [["currency/gp", 5, 4]], synced)), [[44, 43]], "it is no version, so nothing counts as told");
	}
});

test("the Mode of a feature goes to the table and back, and a broken one does not", async t => {
	const {gm, player, hero} = await table(t);
	const id = "armor-model:artificer|hb";
	const modes = value => d => ({...d, state: {...d.state, modes: {[id]: value}}});
	const at = async app => (await load(app, hero.id)).data.state.modes?.[id];
	await change(player, hero.id, modes("bulwark"));
	await until(async () => await at(gm) === "bulwark", "the Mode at the table");
	await change(gm, hero.id, modes("shade"));
	await until(async () => await at(player) === "shade", "the Mode of the DM");
	const doc = await load(gm, hero.id);
	assert.deepEqual(readCharacter(doc, hero.id, null).data.state.modes, {[id]: "shade"});
	const character = readCharacter({...doc, data: modes("<b>")(doc.data)}, hero.id, null);
	assert.equal("modes" in character.data.state, false);
});

test("an effect that the DM puts on a character arrives at the player, and a made-up one does not", async t => {
	const {gm, player, hero} = await table(t);
	const effects = value => d => ({...d, state: {...d.state, spellEffects: value}});
	const at = async app => (await load(app, hero.id)).data.state.spellEffects;
	await change(gm, hero.id, effects({"bless|xphb": {}}));
	await until(async () => (await at(player))?.["bless|xphb"], "the effect of the DM");
	await change(player, hero.id, effects(undefined));
	await until(async () => !await at(gm), "the end of the effect");
	const doc = await load(gm, hero.id);
	const character = readCharacter({...doc, data: effects({"bless|xphb": {own: true}, "<b>|x": {}, "guidance|xphb": {choice: "<b>"}, "shield|xphb": {}})(doc.data)}, hero.id, null);
	assert.deepEqual(character.data.state.spellEffects, {"shield|xphb": {}});
});

test("a value that got lost comes to the page of the character, once", async t => {
	const all = await table(t);
	const {gm, player, hero} = all;
	const hp = n => d => ({...d, state: {...d.state, hp: {...d.state.hp, current: n}}});
	await apart(all);
	await change(gm, hero.id, hp(2));
	await wait(20);
	await change(player, hero.id, hp(9));
	const {version} = await load(player, hero.id);
	await together(all);
	await until(async () => (await load(player, hero.id)).version > version, "the new version");
	const take = async () => (await player.api("POST", `/api/local/notices/${hero.id}`)).notices;
	assert.deepEqual(await take(), [{field: "state.hp.current", kept: false, lost: 2, value: 9}]);
	assert.deepEqual(await take(), []);
	assert.equal((await load(gm, hero.id)).data.state.hp.current, 9);
});

test("a level that the table refuses comes back to what it was", async t => {
	const all = await table(t);
	const {gm, player, base, hero} = all;
	const up = n => change(player, hero.id, d => ({...d, levels: Array.from({length: n}, () => ({class: "fighter|tst", hp: null}))}));
	await up(1);
	await until(async () => (await load(gm, hero.id)).data.levels.length === 1, "level 1 at the table");
	await apart(all);
	await gm.api("PUT", base, {leveling: {mode: "milestone"}});
	await up(3); // the player does not know the rule yet
	assert.equal((await load(player, hero.id)).data.levels.length, 3);
	await together(all);
	await until(async () => (await load(player, hero.id)).data.levels.length === 1, "the old level");
	assert.deepEqual((await player.api("POST", `/api/local/notices/${hero.id}`)).notices.map(n => [n.field, n.rule]), [["levels", "locked"]]);
});

test("an old change does not count as a new one", async t => {
	const all = await table(t);
	const {gm, player, hero} = all;
	const hp = n => d => ({...d, state: {...d.state, hp: {...d.state.hp, current: n}}});
	await apart(all);
	await change(player, hero.id, hp(9));
	await player.store.run(async () => {
		const doc = player.store.characters.get(hero.id);
		await player.store.characters.put({...doc, times: {}}); // as after 30 days
	});
	await change(gm, hero.id, hp(1));
	await together(all);
	await until(async () => (await load(player, hero.id)).data.state.hp.current === 1, "the newer value");
});

test("leaving always works, and the table learns it later", async t => {
	const all = await table(t);
	const {gm, player, base, invite, hero} = all;
	await apart(all);
	await player.api("POST", `${base}/leave`, {characterId: hero.id});
	assert.equal((await load(player, hero.id)).partyId, null);
	await gm.api("POST", `/api/local/table/${all.party.id}`, {open: true});
	await until(async () => (await gm.api("GET", `/api/local/table/${all.party.id}`)).state === "open", "the open table");
	await player.api("POST", "/api/parties/join", {code: invite, characterId: hero.id});
	assert.deepEqual((await gm.api("GET", base)).party.members.map(m => m.name), ["Frodo"]);

	// A table that answers with errors keeps nobody.
	const real = gm.ledger.handle.bind(gm.ledger);
	gm.ledger.handle = async (...args) => {
		if (String(args[2]).endsWith("/leave")) throw new Error("no");
		return real(...args);
	};
	await player.api("DELETE", `/api/characters/${hero.id}`);
	await fails(load(player, hero.id), 404);
	assert.equal((await gm.api("GET", base)).party.members.length, 1);
	gm.ledger.handle = real;
	// The next start of the app tells it.
	const again = all.open({db: player.db});
	await again.start();
	await until(async () => !(await gm.api("GET", base)).party.members.length, "the end at the table");
});

test("one of two characters gets removed: only that one is free", async t => {
	const {gm, player, party, base, hero} = await table(t);
	const {id} = await create(player, "Sam");
	await player.api("POST", "/api/parties/join", {partyId: party.id, characterId: id});
	await gm.api("POST", `${base}/leave`, {characterId: hero.id});
	await until(async () => (await load(player, hero.id)).partyId === null, "the free character");
	assert.equal((await load(player, id)).partyId, party.id);
});

test("a new name reaches the table, and so does a new address of the table", async t => {
	const all = await table(t);
	const {net, gm, player, party, base, hero, invite} = all;
	await player.api("PUT", "/api/local/name", {name: "Elijah W."});
	await until(async () => (await gm.api("GET", base)).party.members[0].player === "Elijah W.", "the new name");

	// Somebody else takes the address while the game master is away.
	const [code] = invite.split(".");
	await apart(all);
	await until(() => !net.places.has(code), "the free address");
	net.places.set(code, line => line.close());
	await gm.api("POST", `/api/local/table/${party.id}`, {open: true});
	await until(async () => (await gm.api("GET", `/api/local/table/${party.id}`)).state === "elsewhere", "the lost address");
	const {invite: next} = await gm.api("POST", `/api/local/table/${party.id}/renew`, {address: true});
	assert.notEqual(next.split(".")[0], code);
	await until(async () => (await gm.api("GET", `/api/local/table/${party.id}`)).state === "open", "the new address");
	assert.deepEqual(await player.api("POST", "/api/local/invite", {code: next}), {partyId: party.id});
	await setCoins(player, hero.id, 6);
	await until(async () => await coins(gm, hero.id) === 6, "the coins over the new address");
	assert.deepEqual(await player.api("POST", "/api/local/invite", {code: "rubbish"}), {partyId: null});
});

test("closing the table in one tab closes it in every tab", async t => {
	const net = new FakeNet();
	const channels = [];
	const channel = () => {
		const own = {onmessage: null, postMessage: data => channels.forEach(c => c !== own && setImmediate(() => c.onmessage?.({data: structuredClone(data)})))};
		channels.push(own);
		return own;
	};
	const first = makeApp(net, {channel: channel()});
	const second = makeApp(net, {db: first.db, channel: channel()});
	t.after(() => [first, second].forEach(a => a.close()));
	const {party} = await first.api("POST", "/api/parties", {name: "One", ruleset: "2024"});
	await first.api("POST", `/api/local/table/${party.id}`, {open: true});
	await until(() => second.host.state(party.id).state === "elsewhere", "the second tab");
	await second.api("POST", `/api/local/table/${party.id}`, {open: false});
	await until(() => first.host.state(party.id).state === "off" && second.host.state(party.id).state === "off", "both tabs");
});

test("the pages get only what they understand from a table", () => {
	const roll = {id: "roll00001", at: "2026-01-01T00:00:00Z", username: "x".repeat(500), result: {expression: "1d20", total: 7, natural: 7, parts: [{type: "dice", sign: 1, count: 1, faces: 20, rolls: [7], kept: [0]}]}, extra: 1};
	const {log} = readAnswer({log: [{id: "x", result: null}, null, 5, roll, {...roll, result: {total: "7"}}]});
	assert.equal(log.length, 1);
	assert.deepEqual([log[0].username.length, log[0].extra, log[0].result.parts[0].kept], [80, undefined, [0]]);
	assert.deepEqual(readAnswer({treasury: {coins: {gp: "x", sp: 3}, items: [{id: "item00001", name: "Rope", qty: 1}, {id: 5}], history: [{kind: "toString"}]}}).treasury, {coins: {cp: 0, sp: 3, ep: 0, gp: 0, pp: 0}, version: 0, items: [{id: "item00001", name: "Rope", qty: 1, note: null, key: null}], history: []});
	assert.deepEqual(readAnswer({initiative: null, notes: {}, constructor: 1}), {ok: true, notes: [], initiative: {round: 1, started: false, currentId: null, combatants: []}});
	const clock = {id: "clock0001", name: "The ritual", steps: 6, value: 4, visible: false, version: 3, createdAt: "2026-01-01T00:00:00Z", secret: 1};
	assert.deepEqual(readAnswer({clocks: [clock, {...clock, steps: 1e9}, {...clock, value: 7}, {...clock, name: "x".repeat(200)}, {...clock, id: "../x"}, null]}).clocks, [{id: "clock0001", name: "The ritual", steps: 6, value: 4, visible: true, version: 3, createdAt: "2026-01-01T00:00:00.000Z"}]);
	assert.throws(() => readEvent("clocks", {op: "upsert", clock: {...clock, steps: 13}}));
	const token = readAnswer({initiative: {combatants: [{id: "npc000001", name: "Orc", token: "https://evil.example/x.png"}]}}).initiative.combatants[0].token;
	assert.equal(token, null);
	const fight = {combatants: ["npc", "pc"].map((kind, i) => ({id: `figure00${i}`, kind, name: "Orc", monsterKey: "orc|tst", ac: 13, hp: 15}))};
	for (const read of [readAnswer({initiative: fight}).initiative, readEvent("initiative", fight)]) assert.doesNotMatch(JSON.stringify(read), /monsterKey|orc\|tst|"ac"|"hp"/);
	const textOf = value => readEvent("roll", {...roll, text: value}).text;
	assert.deepEqual([textOf("A map"), textOf("x".repeat(5000)).length, textOf({a: 1}), textOf(undefined)], ["A map", 300, null, null]);
	assert.throws(() => readAnswer({roll: {result: null}}));
	assert.throws(() => readAnswer({party: {}}));
	assert.equal(readEvent("roll", {id: "x"}), null);
	assert.equal(readEvent("anything", {}), null);
	assert.deepEqual(readEvent("party", {deleted: true}), {reload: true});
});

test("a change of the table is not lost when the player takes an own change back at the same moment", async t => {
	const {gm, player, base, hero} = await table(t);
	await gm.api("POST", `${base}/treasury/coins`, {delta: {gp: 10}});
	// The answer of the table waits, so that the player can change the coins in between.
	const {send} = Channel.prototype;
	let inside, release;
	const held = new Promise(resolve => (inside = resolve));
	const gate = new Promise(resolve => (release = resolve));
	t.after(() => (Channel.prototype.send = send));
	Channel.prototype.send = function (m) {
		if (m.t !== "answer" || !m.body?.data) return send.call(this, m);
		Channel.prototype.send = send;
		inside();
		gate.then(() => send.call(this, m));
	};
	await gm.api("POST", `${base}/treasury/split`, {});
	await held;
	await setCoins(player, hero.id, 4);
	// The player keeps the version that the table told last, so a new one means that the answer came in.
	const known = () => [...player.db.rows.values()].find(r => r.key.startsWith("tables/") && r.doc).doc.characters[hero.id].version;
	const old = known();
	release();
	await until(() => known() !== old, "the answer of the table");
	assert.equal(await coins(player, hero.id), 4, "the own change stays");
	await setCoins(player, hero.id, 5);
	await until(async () => await coins(player, hero.id) === 15, "the coins of the split");
	assert.equal(await coins(gm, hero.id), 15);

	// The same, but the player keeps the own change: both count.
	await setCoins(player, hero.id, 12);
	await until(async () => await coins(gm, hero.id) === 12, "the coins of the player");
	assert.equal(await coins(player, hero.id), 12);
});

test("a character from a backup file reaches the open table", async t => {
	const {gm, player, hero} = await table(t);
	const file = await player.api("GET", "/api/local/backup");
	file.characters[0].updatedAt = new Date(Date.now() + 1000).toISOString();
	file.characters[0].data.name = "Restored";
	assert.equal((await player.api("POST", "/api/local/restore", file)).updated, 1);
	await until(async () => (await load(gm, hero.id)).data.name === "Restored", "the name at the table");
});

test("the limit for a stranger is for the whole handshake", async t => {
	const {net, invite} = await table(t);
	const channel = new Channel(await net.transport().connect(invite.split(".")[0]));
	const pad = "x".repeat(3000);
	const got = [];
	channel.onMessage = m => got.push(m.t);
	channel.send({t: "hello", v: "ledger-table-1", mode: "invite", user: "", nonce: "0".repeat(32), pad});
	await until(() => got.length, "the challenge");
	assert.equal(channel.closed, false);
	channel.send({t: "proof", proof: "0".repeat(64), pad});
	await until(() => channel.closed, "the end of the line");
	assert.deepEqual(got, ["challenge"], "closed without the answer to a wrong proof");
});

test("the version of a character and the key of a player have a fixed form", () => {
	const access = {user: "aaaaaaaaaaaaaaaa", key: "0f".repeat(32)};
	assert.deepEqual(readAccess({...access, more: 1}), access);
	for (const bad of [null, {}, {...access, user: "../x"}, {...access, user: 5}, {...access, key: "x".repeat(1e6)}, {...access, key: {}}]) assert.throws(() => readAccess(bad));
	assert.equal(readVersion({version: 7}), 7);
	for (const version of [undefined, null, "7", -1, 1.5, {}, "x".repeat(1e6)]) assert.throws(() => readVersion({version}));
});
