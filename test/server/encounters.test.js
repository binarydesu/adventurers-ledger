// Prepared encounters and the tables of the planner: only the game master sees the encounters, versions, limits and routes.
import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {loadConfig} from "../../server/config.js";
import {createServer} from "../../server/index.js";
import {newCharacter} from "../../shared/character.js";
import {ENCOUNTER_LIMITS} from "../../shared/encounter-plan.js";

let app;
let base;

class Client {
	constructor () {
		this.cookie = null;
	}

	async req (method, url, body) {
		const headers = {"X-Requested-With": "ledger", ...(body === undefined ? {} : {"Content-Type": "application/json"}), ...(this.cookie ? {Cookie: this.cookie} : {})};
		const res = await fetch(base + url, {method, headers, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body)});
		const set = res.headers.get("set-cookie");
		if (set) this.cookie = set.split(";")[0];
		return {status: res.status, data: await res.json().catch(() => null)};
	}
}

const dm = new Client();
const bob = new Client();
const outsider = new Client();
let party;
let hero;
const E = () => `/api/parties/${party.id}/encounters`;
const wolf = (more = {}) => ({key: "Test Goblin|TST", name: "Test Goblin", cr: "1/4", count: 3, ...more});

before(async () => {
	const fx = await writeFixtures(await tempDir("ledger-en-fx-"));
	process.env.FIVETOOLS_DIR = fx;
	const cfg = {...loadConfig({}), storageDir: await tempDir("ledger-en-st-"), staticDir: path.join(fx, "no-static"), port: 0, host: "127.0.0.1", logRequests: false};
	cfg.cacheDir = path.join(cfg.storageDir, "cache");
	app = await createServer(cfg, {log: () => {}});
	base = `http://127.0.0.1:${(await app.start()).port}`;
	assert.equal((await dm.req("POST", "/api/setup", {username: "gamemaster", password: "correct horse battery"})).status, 201);
	for (const [client, name] of [[bob, "bob"], [outsider, "dave"]]) {
		const {tempPassword} = (await dm.req("POST", "/api/admin/users", {username: name})).data;
		await client.req("POST", "/api/login", {username: name, password: tempPassword});
		assert.equal((await client.req("POST", "/api/account/password", {current: tempPassword, next: `${name} has a long passphrase`})).status, 200);
	}
	party = (await dm.req("POST", "/api/parties", {name: "Planners", ruleset: "2024"})).data.party;
	hero = (await bob.req("POST", "/api/characters", {data: newCharacter({name: "Bob's Hero"})})).data.character;
	assert.equal((await bob.req("POST", "/api/parties/join", {code: party.inviteCode, characterId: hero.id})).status, 200);
	for (let i = 0; i < 100 && !app.data.compendium; i++) await new Promise(r => setTimeout(r, 50));
});

after(async () => {
	await app.stop();
	delete process.env.FIVETOOLS_DIR;
});

test("players and outsiders see and change nothing", async () => {
	const made = (await dm.req("POST", E(), {name: "Secret ambush", monsters: [wolf()]})).data.encounters[0];
	for (const [client, status] of [[new Client(), 401], [outsider, 404], [bob, 403]]) {
		assert.equal((await client.req("GET", E())).status, status);
		assert.equal((await client.req("POST", E(), {name: "x"})).status, status);
		assert.equal((await client.req("PUT", `${E()}/${made.id}`, {...made, name: "x"})).status, status);
		assert.equal((await client.req("DELETE", `${E()}/${made.id}`)).status, status);
	}
	for (const url of [`/api/parties/${party.id}`, "/api/parties", `/api/parties/${party.id}/initiative`, `/api/parties/${party.id}/log`]) {
		assert.ok(!JSON.stringify((await bob.req("GET", url)).data).includes("Secret ambush"), url);
	}
	assert.equal((await dm.req("GET", E())).data.encounters.length, 1);
	assert.equal((await dm.req("DELETE", `${E()}/${made.id}`)).status, 200);
});

test("create, change with the version, and delete", async () => {
	const [made] = (await dm.req("POST", E(), {name: "Bridge"})).data.encounters;
	assert.deepEqual([made.version, made.monsters, made.guests], [1, [], []]);
	const changed = await dm.req("PUT", `${E()}/${made.id}`, {...made, id: "other", monsters: [wolf()], absent: [hero.id], guests: [3], note: "Fog"});
	assert.equal(changed.status, 200);
	assert.deepEqual(changed.data.encounters[0], {id: made.id, version: 2, name: "Bridge", monsters: [{key: "test goblin|tst", name: "Test Goblin", cr: "1/4", count: 3}], note: "Fog", absent: [hero.id], guests: [3], lootId: null});
	assert.equal((await dm.req("PUT", `${E()}/${made.id}`, made)).status, 409, "an old version loses");
	assert.equal((await dm.req("PUT", `${E()}/${made.id}`, {...changed.data.encounters[0], monsters: [wolf({count: 0})]})).status, 400);
	assert.equal((await dm.req("PUT", `${E()}/${"a".repeat(32)}`, made)).status, 404);
	assert.equal((await dm.req("PUT", `${E()}/toString`, made)).status, 404);
	for (const body of ["[1]", "null", "5", "{bad", {}, {name: ""}]) assert.equal((await dm.req("POST", E(), body)).status, 400, String(body));
	assert.equal((await dm.req("DELETE", `${E()}/${made.id}`)).data.encounters.length, 0);
	assert.equal((await dm.req("DELETE", `${E()}/${made.id}`)).status, 404);
});

test("the same monster can have a row for each round", async () => {
	const monsters = [wolf(), wolf({count: 2, arrives: 3})];
	const made = (await dm.req("POST", E(), {name: "Two waves", monsters})).data.encounters.at(-1);
	assert.deepEqual(made.monsters.map(m => [m.key, m.count, m.arrives]), [["test goblin|tst", 3, undefined], ["test goblin|tst", 2, 3]]);
	assert.equal((await dm.req("PUT", `${E()}/${made.id}`, {...made, monsters: [wolf(), wolf()]})).status, 400);
	assert.equal((await dm.req("DELETE", `${E()}/${made.id}`)).status, 200);
});

test("a party has a limit of encounters", async () => {
	app.store.parties.get(party.id).encounters = Array.from({length: ENCOUNTER_LIMITS.encounters}, (_, i) => ({id: `e${String(i).padStart(11, "0")}`, version: 1, name: "x", monsters: [], note: "", absent: [], guests: [], lootId: null}));
	assert.equal((await dm.req("POST", E(), {name: "one more"})).status, 400);
	delete app.store.parties.get(party.id).encounters;
});

test("the tables and the monsters by key", async () => {
	assert.equal((await new Client().req("GET", "/api/data/game-tables")).status, 401);
	const {tables} = (await bob.req("GET", "/api/data/game-tables")).data;
	assert.deepEqual([tables.budget["2024"][0], tables.multipliers.length, tables.loot["2024"].hoard.length], [[40, 80, 120], 4, 2]);
	const by = async keys => (await dm.req("GET", `/api/data/monsters?${keys.map(k => `k=${encodeURIComponent(k)}`).join("&")}`)).data.results;
	const found = await by(["test goblin|tst", "nobody|tst", "__proto__"]);
	assert.deepEqual(found.map(m => [m.k, m.ac, m.hp, m.init]), [["test goblin|tst", 15, 7, 2]]);
	assert.deepEqual(await by(["constructor"]), []);
	const row = (await dm.req("GET", "/api/data/monsters?list=1")).data.monsters.find(r => r[0] === "Test Goblin");
	assert.deepEqual(row.slice(7), [null, ["forest", "hill"], ["any"], ""]);
});
