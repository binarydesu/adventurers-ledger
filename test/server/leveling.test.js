// Levels in a party: the DM chooses the way, releases levels and gives experience points. The server refuses the rest.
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
	async req (method, url, body) {
		const res = await fetch(base + url, {method, headers: {"X-Requested-With": "ledger", ...(body === undefined ? {} : {"Content-Type": "application/json"}), ...(this.cookie ? {Cookie: this.cookie} : {})}, body: body === undefined ? undefined : JSON.stringify(body)});
		const set = res.headers.get("set-cookie");
		if (set) this.cookie = set.split(";")[0];
		return {status: res.status, data: await res.json().catch(() => null)};
	}
}

const dm = new Client();
const bob = new Client();
const outsider = new Client();
const steps = Array.from({length: 20}, (_, i) => i * 100);
const levels = (n, more = {}) => Array.from({length: n}, () => ({class: "fighter|tst", hp: null, ...more}));
let party;
let hero;
let own;
const P = (more = "") => `/api/parties/${party.id}${more}`;
const charOf = async (id = hero.id, client = bob) => (await client.req("GET", `/api/characters/${id}`)).data.character;
const change = (field, value, old = null) => ({field, old, value, age: 0});
const save = (client, changes, id = hero.id) => client.req("PATCH", `/api/characters/${id}`, {sender: "tester-01", version: 0, changes});
/** The changes that the rule of the party refused. */
const refused = res => res.data.notices.map(n => n.rule).filter(Boolean);
const member = async (client = dm) => (await client.req("GET", P())).data.party.members.find(m => m.characterId === hero.id);

before(async () => {
	const fx = await writeFixtures(await tempDir("ledger-lv-fx-"));
	process.env.FIVETOOLS_DIR = fx;
	const cfg = {...loadConfig({}), storageDir: await tempDir("ledger-lv-st-"), staticDir: path.join(fx, "no-static"), port: 0, host: "127.0.0.1", logRequests: false};
	cfg.cacheDir = path.join(cfg.storageDir, "cache");
	app = await createServer(cfg, {log: () => {}});
	base = `http://127.0.0.1:${(await app.start()).port}`;
	assert.equal((await dm.req("POST", "/api/setup", {username: "gamemaster", password: "correct horse battery"})).status, 201);
	for (const [client, name] of [[bob, "bob"], [outsider, "dave"]]) {
		const {tempPassword} = (await dm.req("POST", "/api/admin/users", {username: name})).data;
		await client.req("POST", "/api/login", {username: name, password: tempPassword});
		assert.equal((await client.req("POST", "/api/account/password", {current: tempPassword, next: `${name} has a long passphrase`})).status, 200);
	}
	party = (await dm.req("POST", "/api/parties", {name: "Climbers", ruleset: "2024"})).data.party;
	const make = async (client, name) => (await client.req("POST", "/api/characters", {data: {...newCharacter({name}), levels: levels(3)}})).data.character;
	hero = await make(bob, "Bob's Hero");
	own = await make(dm, "The DM's own");
	for (const [client, c] of [[bob, hero], [dm, own]]) assert.equal((await client.req("POST", "/api/parties/join", {code: party.inviteCode, characterId: c.id})).status, 200);
});

after(async () => {
	await app.stop();
	delete process.env.FIVETOOLS_DIR;
});

test("levels: without a rule, the player gains levels freely", async () => {
	assert.equal((await dm.req("GET", P())).data.party.leveling, null);
	assert.equal((await member()).granted, null);
	const res = await save(bob, [change("levels", levels(4))]);
	assert.deepEqual([res.status, refused(res)], [200, []]);
	assert.equal((await dm.req("POST", P("/levels"), {levels: {[hero.id]: 9}})).status, 400);
	await save(bob, [change("levels", levels(3), levels(4))]);
	assert.equal((await charOf()).data.levels.length, 3);
});

test("levels: only the DM sets the rule, and a wrong one is refused", async () => {
	assert.equal((await bob.req("PUT", P(), {leveling: {mode: "milestone"}})).status, 403);
	for (const bad of [{mode: "fast"}, "xp", {mode: "xp"}, {mode: "xp", steps: [0, 1]}]) assert.equal((await dm.req("PUT", P(), {leveling: bad})).status, 400, JSON.stringify(bad));
	const res = await dm.req("PUT", P(), {leveling: {mode: "milestone"}});
	assert.equal(res.data.party.leveling.mode, "milestone");
	assert.equal((await member(bob)).granted, 3, "the level that the character has when the rule starts");
	assert.equal((await dm.req("PUT", P(), {name: "Climbers"})).data.party.leveling.mode, "milestone", "a save of other settings keeps it");
});

test("levels: a level that is not released stays out, and the other changes of the save count", async () => {
	const res = await save(bob, [change("levels", levels(4)), change("details/notes", "Up!")]);
	assert.equal(res.status, 200);
	assert.deepEqual(res.data.notices.map(n => [n.field, n.kept, n.rule]), [["levels", true, "locked"]]);
	assert.equal(res.data.data.levels.length, 3, "the answer has the document of the server");
	const now = await charOf();
	assert.deepEqual([now.data.levels.length, now.data.details.notes], [3, "Up!"]);
	const whole = await bob.req("PUT", `/api/characters/${hero.id}`, {version: now.version, data: {...now.data, levels: levels(4)}});
	assert.deepEqual([whole.status, whole.data.error], [403, "level_locked"]);
	assert.equal(refused(await save(dm, [change("levels", levels(4))], own.id)).length, 0, "the DM is free with the own character");
});

test("levels: the DM releases a level and takes an unused one back", async () => {
	for (const [client, body, status] of [[bob, {levels: {[hero.id]: 4}}, 403], [outsider, {levels: {[hero.id]: 4}}, 404], [dm, {}, 400], [dm, {levels: []}, 400], [dm, {levels: {[hero.id]: 21}}, 400], [dm, {levels: {[hero.id]: "4"}}, 400], [dm, {levels: {toString: 4}}, 404]]) assert.equal((await client.req("POST", P("/levels"), body)).status, status, JSON.stringify(body));
	assert.equal((await dm.req("POST", P("/levels"), {levels: {[hero.id]: 4}})).status, 200);
	assert.equal((await bob.req("GET", "/api/characters")).data.characters[0].levelReady, true);
	assert.equal((await dm.req("POST", P("/levels"), {levels: {[hero.id]: 1}})).data.party.members[0].granted, 3, "not below the level of the character");
	await dm.req("POST", P("/levels"), {levels: {[hero.id]: 4}});
	assert.deepEqual(refused(await save(bob, [change("levels", levels(4))])), []);
	assert.deepEqual(refused(await save(bob, [change("levels", levels(5))])), ["locked"]);
	assert.equal((await bob.req("GET", "/api/characters")).data.characters[0].levelReady, false);
});

test("levels: the DM can ask for average hit points and one class", async () => {
	await dm.req("PUT", P(), {leveling: {mode: "milestone", averageHp: true, multiclass: false}});
	await dm.req("POST", P("/levels"), {levels: {[hero.id]: 5}});
	const with5 = more => [...levels(4), {class: "fighter|tst", hp: null, ...more}];
	assert.equal((await save(bob, [change("levels", with5({hp: 10}))])).data.notices[0].rule, "hp");
	assert.equal((await save(bob, [change("levels", with5({class: "wizard|tst"}))])).data.notices[0].rule, "multiclass");
	assert.deepEqual(refused(await save(bob, [change("levels", with5())])), []);
});

test("levels: experience points open levels, and only the DM gives them", async () => {
	assert.equal((await dm.req("PUT", P(), {leveling: {mode: "xp", steps}})).status, 200);
	const res = await save(bob, [change("state.xp", 5000)]);
	assert.deepEqual([res.data.notices[0].rule, res.data.data.state.xp], ["xp", undefined]);
	for (const [client, awards, status] of [[bob, {[hero.id]: 50}, 403], [outsider, {[hero.id]: 50}, 404], [dm, {[hero.id]: 1.5}, 400], [dm, {[hero.id]: 1e9}, 400], [dm, {nobody: 5}, 404]]) assert.equal((await client.req("POST", P("/xp"), {awards})).status, status, JSON.stringify(awards));
	// Level 5 starts at 400, so the first points count from there.
	assert.equal((await dm.req("POST", P("/xp"), {awards: {[hero.id]: 60}})).data.party.members[0].state.xp, 460);
	assert.equal((await save(bob, [change("levels", levels(6))])).data.notices[0].rule, "locked");
	await dm.req("POST", P("/xp"), {awards: {[hero.id]: 40}});
	assert.deepEqual(refused(await save(bob, [change("levels", levels(6))])), []);
	await dm.req("POST", P("/xp"), {awards: {[hero.id]: -5000}});
	const now = await charOf();
	assert.deepEqual([now.data.state.xp, now.data.levels.length], [0, 6], "a level stays when points go");
	const {xp: _xp, ...old} = now.data.state;
	assert.equal((await bob.req("PATCH", `/api/characters/${hero.id}/state`, {state: {...old, xp: 9000}})).status, 200);
	assert.equal((await charOf()).data.state.xp, 0, "the old route does not change the points");
});

test("levels: the plan of a player is private", async () => {
	assert.equal((await save(bob, [change("plan", {levels: levels(8), choices: {}, subclasses: {}, pools: {}})])).status, 200);
	assert.equal((await charOf()).data.plan.levels.length, 8);
	const seen = await charOf(hero.id, dm);
	assert.equal("plan" in seen.data, false);
	assert.ok(!JSON.stringify((await dm.req("GET", P())).data).includes("\"plan\""));
	assert.equal((await save(bob, [change("plan", null)])).status, 200);
	assert.equal("plan" in (await charOf()).data, false);
});

test("levels: back to free, and the released levels are gone", async () => {
	assert.equal((await dm.req("PUT", P(), {leveling: {mode: "free"}})).data.party.leveling, null);
	assert.equal((await member()).granted, null);
	assert.deepEqual(refused(await save(bob, [change("levels", levels(12))])), []);
	assert.deepEqual(refused(await save(bob, [change("state.xp", 777)])), []);
	assert.equal((await bob.req("GET", "/api/characters")).data.characters[0].levelReady, null);
	assert.equal((await charOf()).data.state.xp, 777);
	// The player stops to count.
	assert.equal((await save(bob, [change("state.xp", null, 777)])).status, 200);
	assert.equal("xp" in (await charOf()).data.state, false);
});
