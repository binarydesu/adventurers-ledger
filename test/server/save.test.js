// The save of single fields: who may change what, what an answer shows, and two writers at the same time.
import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {loadConfig} from "../../server/config.js";
import {createServer} from "../../server/index.js";
import {newCharacter} from "../../shared/character.js";

let app;
let base;

class Client {
	constructor () {
		this.cookie = null;
	}

	async req (method, url, {body, headers = {}} = {}) {
		const h = {"X-Requested-With": "ledger", ...headers};
		if (body !== undefined) h["Content-Type"] = "application/json";
		if (this.cookie) h.Cookie = this.cookie;
		const res = await fetch(base + url, {method, headers: h, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body), redirect: "manual"});
		const sc = res.headers.get("set-cookie");
		if (sc) this.cookie = sc.split(";")[0];
		let data = null;
		try {
			data = await res.json();
		} catch { /* not json */ }
		return {status: res.status, data};
	}
}

const admin = new Client();
const dm = new Client();
const bob = new Client();
const carol = new Client();
const dave = new Client(); // not in the party
let party;
let bobChar;
let carolChar;

before(async () => {
	const fx = await writeFixtures(await tempDir("ledger-sv-fx-"));
	process.env.FIVETOOLS_DIR = fx;
	const cfg = {...loadConfig({}), storageDir: await tempDir("ledger-sv-st-"), staticDir: path.join(fx, "no-static"), port: 0, host: "127.0.0.1", logRequests: false};
	cfg.cacheDir = path.join(cfg.storageDir, "cache");
	app = await createServer(cfg, {log: () => {}});
	const addr = await app.start();
	base = `http://127.0.0.1:${addr.port}`;
	assert.equal((await admin.req("POST", "/api/setup", {body: {username: "gamemaster", password: "correct horse battery"}})).status, 201);
	for (const [client, name] of [[dm, "dmuser"], [bob, "bob"], [carol, "carol"], [dave, "dave"]]) {
		const created = await admin.req("POST", "/api/admin/users", {body: {username: name}});
		await client.req("POST", "/api/login", {body: {username: name, password: created.data.tempPassword}});
		assert.equal((await client.req("POST", "/api/account/password", {body: {current: created.data.tempPassword, next: `${name} has a long passphrase`}})).status, 200);
	}
	party = (await dm.req("POST", "/api/parties", {body: {name: "Loot Table", ruleset: "2024"}})).data.party;
	for (const [client, name] of [[bob, "Bob's Hero"], [carol, "Carol's Hero"]]) {
		const ch = (await client.req("POST", "/api/characters", {body: {data: newCharacter({name})}})).data.character;
		assert.equal((await client.req("POST", "/api/parties/join", {body: {code: party.inviteCode, characterId: ch.id}})).status, 200);
		if (client === bob) bobChar = ch;
		else carolChar = ch;
	}
});

after(async () => {
	await app.stop();
	delete process.env.FIVETOOLS_DIR;
});

const change = (field, old, value, age = 0) => ({field, old, value, age});
const save = (client, id, changes, extra = {}) => client.req("PATCH", `/api/characters/${id}`, {body: {sender: "tester-01", version: 0, changes, ...extra}});
const charOf = async (client, id) => (await client.req("GET", `/api/characters/${id}`)).data.character;

const note = {id: "j1", date: "", title: "Secret plan", text: ""};

test("save: the owner changes everything, the DM only the play state, the others nothing", async () => {
	const id = bobChar.id;
	const journal = [change("journal/j1", null, note)];
	const hp = [change("state.hp.current", null, 9)];
	assert.equal((await save(new Client(), id, hp)).status, 401);
	assert.equal((await save(dave, id, hp)).status, 404, "an outsider learns nothing");
	assert.equal((await save(carol, id, hp)).status, 403, "another player of the party");
	const own = await save(bob, id, journal);
	assert.equal(own.status, 200);
	assert.equal(own.data.data.journal.length, 1, "the owner gets the journal");

	for (const changes of [journal, [change("name", "Bob's Hero", "Mine")], [change("currency/gp", 0, 9)], [change("order:inventory", [], [])], [...hp, change("name", "x", "y")]]) {
		assert.equal((await save(dm, id, changes)).status, 403, changes[0].field);
	}
	const saved = await save(dm, id, hp);
	assert.equal(saved.status, 200);
	assert.equal(saved.data.data.state.hp.current, 9);
	assert.ok(!JSON.stringify(saved.data).includes("Secret plan"), "the DM does not get the journal");
	// The answer to a request that changes nothing is no way around it.
	const nothing = await save(dm, id, []);
	assert.equal(nothing.status, 200);
	assert.ok(!JSON.stringify(nothing.data).includes("Secret plan"));
	const doc = await charOf(bob, id);
	assert.deepEqual([doc.data.name, doc.data.currency.gp, doc.data.state.hp.current, doc.data.journal.length], ["Bob's Hero", 0, 9, 1]);
	assert.ok(!("times" in doc), "the times stay on the server");
});

test("save: the DM changes an additional ability score during play, but not the score of the player", async () => {
	const id = bobChar.id;
	assert.equal((await save(dm, id, [change("abilities", {method: "manual", base: {}}, {method: "manual", base: {}, more: {hon: 20}})])).status, 403);
	assert.equal((await save(carol, id, [change("state.scoreChange/hon", null, 1)])).status, 403, "another player of the party");
	assert.equal((await save(dm, id, [change("state.scoreChange/hon", null, 1)], {summary: {more: {hon: 12, luck: 3}}})).status, 200);
	assert.deepEqual((await charOf(bob, id)).data.state.scoreChange, {hon: 1});
	const members = async client => (await client.req("GET", `/api/parties/${party.id}`)).data.party.members;
	assert.deepEqual((await members(dm)).find(m => m.characterId === id).summary.more, {hon: 12});
	for (const bad of [30, "1", 1.5, {}]) assert.equal((await save(dm, id, [change("state.scoreChange/hon", 1, bad)])).status, 400, JSON.stringify(bad));
	assert.equal((await save(dm, id, [change("state.scoreChange/hon", 1, null)])).status, 200);
	assert.equal("scoreChange" in (await charOf(bob, id)).data.state, false);
});

test("save: the DM changes a Mode of a feature like the rest of the play state, and another player does not", async () => {
	const id = bobChar.id;
	const field = "state.modes/armor-model:artificer|hb";
	assert.equal((await save(carol, id, [change(field, null, "shade")])).status, 403);
	assert.equal((await save(dm, id, [change(field, null, "shade")])).status, 200);
	assert.deepEqual((await charOf(bob, id)).data.state.modes, {"armor-model:artificer|hb": "shade"});
	assert.equal((await save(bob, id, [change("state.modes/toString", null, "shade")])).status, 400);
	assert.equal((await save(bob, id, [change(field, "shade", null)])).status, 200);
	assert.equal("modes" in (await charOf(bob, id)).data.state, false);
});

test("save: only known fields and valid values, and a refused save changes nothing", async () => {
	const id = bobChar.id;
	const before = await charOf(bob, id);
	const ok = change("details/age", null, "33");
	for (const changes of [undefined, "x", {}, [null], [change("ownerId", null, "x")], [change("version", 1, 99)], [change("choices/__proto__", null, 1)], [change("choices/toString", null, 1)], [{...ok, age: -5}], [{...ok, age: null}], [ok, ok], [change("inventory/a", null, {id: "b", ref: "x|tst"})]]) {
		assert.equal((await save(bob, id, changes)).status, 400, JSON.stringify(changes));
	}
	assert.equal((await save(bob, id, [ok], {sender: "x"})).status, 400);
	assert.equal((await save(bob, id, [ok], {sender: null})).status, 400);
	// One bad value refuses the whole save.
	assert.equal((await save(bob, id, [ok, change("name", before.data.name, "x".repeat(200))])).status, 400);
	assert.equal((await save(bob, id, [ok, change("ruleset", "2024", "2014")])).status, 400, "the ruleset of the party");
	assert.deepEqual(await charOf(bob, id), before);
});

test("save: the answer has the whole character only when the sender did not know the newest version", async () => {
	const id = bobChar.id;
	const {version} = await charOf(bob, id);
	const first = await save(bob, id, [change("details/eyes", null, "green")], {version});
	assert.deepEqual([first.data.version, "data" in first.data], [version + 1, false]);
	const again = await save(bob, id, [change("details/eyes", null, "green")], {version: version + 1});
	assert.equal(again.data.version, version + 1, "a second send changes nothing");
	const late = await save(bob, id, [change("details/hair", null, "red")], {version});
	assert.equal(late.data.data.details.eyes, "green");
	assert.deepEqual(late.data.notices, []);
	// A new summary alone is a change that the party must see.
	const sum = await save(bob, id, [], {version: late.data.version, summary: {level: 3}});
	assert.deepEqual([sum.data.version, sum.data.summary.level], [late.data.version + 1, 3]);
	assert.equal((await save(bob, id, [], {version: sum.data.version, summary: {level: 3}})).data.version, sum.data.version);
});

test("save: two writers of one field, and an older change", async () => {
	const id = bobChar.id;
	await save(bob, id, [change("state.hp.current", 9, 20)]);
	const player = await save(bob, id, [change("state.hp.current", 20, 13)], {sender: "player-01"});
	assert.deepEqual(player.data.notices, []);
	const master = await save(dm, id, [change("state.hp.current", 20, 15)], {sender: "master-01"});
	assert.deepEqual(master.data.notices, [{field: "state.hp.current", kept: false, lost: 13, value: 15}]);
	const offline = await save(bob, id, [change("state.hp.current", 20, 1, 3600e3), change("state.exhaustion", 0, 1, 3600e3)], {sender: "player-02"});
	assert.deepEqual(offline.data.notices, [{field: "state.hp.current", kept: true, lost: 1, value: 15}]);
	assert.deepEqual([offline.data.data.state.hp.current, offline.data.data.state.exhaustion], [15, 1], "the other field counts");
	const again = await save(bob, id, [change("state.hp.current", 15, 2, 3600e3)], {sender: "player-02", version: offline.data.version});
	assert.equal(again.data.data.state.hp.current, 15, "a kept value comes back, also to a sender with the newest version");
});

test("save: the coins of a party split stay when an older change arrives", async () => {
	assert.equal((await dm.req("POST", `/api/parties/${party.id}/treasury/coins`, {body: {delta: {gp: 20}}})).status, 200);
	assert.equal((await dm.req("POST", `/api/parties/${party.id}/treasury/split`, {body: {}})).status, 200);
	const res = await save(bob, bobChar.id, [change("currency/gp", 0, 5, 60e3), change("currency/sp", 0, 7, 60e3)]);
	assert.deepEqual([res.data.data.currency.gp, res.data.data.currency.sp], [10, 7]);
	assert.deepEqual(res.data.notices, [{field: "currency/gp", kept: true, lost: 5, value: 10}]);
	// The routes of an older client give their changes a time too.
	const doc = await charOf(bob, bobChar.id);
	assert.equal((await bob.req("PUT", `/api/characters/${bobChar.id}`, {body: {version: doc.version, data: {...doc.data, details: {...doc.data.details, age: "40"}}}})).status, 200);
	assert.equal((await dm.req("PATCH", `/api/characters/${bobChar.id}/state`, {body: {state: {...doc.data.state, exhaustion: 3}}})).status, 200);
	const old = await save(bob, bobChar.id, [change("details/age", null, "20", 60e3), change("state.exhaustion", 0, 5, 60e3)]);
	assert.deepEqual(old.data.notices.map(n => [n.field, n.kept]), [["details/age", true], ["state.exhaustion", true]]);
});
