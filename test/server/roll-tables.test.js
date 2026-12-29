// The roll tables of a DM: they belong to one user, no other user gets anything of them, versions, limits and the backup.
import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import {tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {loadConfig} from "../../server/config.js";
import {createServer} from "../../server/index.js";
import {LiveHub} from "../../server/live.js";
import {Store} from "../../server/store.js";
import {newCharacter} from "../../shared/character.js";
import {DM_TABLE_LIMITS} from "../../shared/dm-tables.js";

let app;
let base;
let storageDir;

class Client {
	constructor () {
		this.cookie = null;
	}

	async req (method, url, body) {
		const binary = Buffer.isBuffer(body);
		const headers = {"X-Requested-With": "ledger", ...(body === undefined ? {} : {"Content-Type": binary ? "application/gzip" : "application/json"}), ...(this.cookie ? {Cookie: this.cookie} : {})};
		const res = await fetch(base + url, {method, headers, body: body === undefined ? undefined : binary || typeof body === "string" ? body : JSON.stringify(body)});
		const set = res.headers.get("set-cookie");
		if (set) this.cookie = set.split(";")[0];
		const buf = Buffer.from(await res.arrayBuffer());
		return {status: res.status, buf, data: res.headers.get("content-type")?.includes("json") ? JSON.parse(buf) : null};
	}
}

const admin = new Client();
const dm = new Client();
const bob = new Client();
let party;
const URL = "/api/roll-tables";
const rumors = (more = {}) => ({name: "Rumors", lines: [{min: 1, max: 3, text: "The baron is a vampire"}, {min: 4, max: 6, text: "The mill hides a vampire"}], ...more});
const list = async client => (await client.req("GET", URL)).data.rollTables;
const make = async (client, more) => (await client.req("POST", URL, rumors(more))).data.rollTables.find(x => x.name === rumors(more).name);
const clear = async client => {
	for (const x of await list(client)) await client.req("DELETE", `${URL}/${x.id}`);
};

before(async () => {
	const fx = await writeFixtures(await tempDir("ledger-tab-fx-"));
	process.env.FIVETOOLS_DIR = fx;
	storageDir = await tempDir("ledger-tab-st-");
	const cfg = {...loadConfig({}), storageDir, staticDir: path.join(fx, "no-static"), port: 0, host: "127.0.0.1", logRequests: false, backupRateFactor: 100};
	cfg.cacheDir = path.join(storageDir, "cache");
	app = await createServer(cfg, {log: () => {}});
	base = `http://127.0.0.1:${(await app.start()).port}`;
	assert.equal((await admin.req("POST", "/api/setup", {username: "theadmin", password: "correct horse battery"})).status, 201);
	for (const [client, name] of [[dm, "gamemaster"], [bob, "bob"]]) {
		const {tempPassword} = (await admin.req("POST", "/api/admin/users", {username: name})).data;
		await client.req("POST", "/api/login", {username: name, password: tempPassword});
		assert.equal((await client.req("POST", "/api/account/password", {current: tempPassword, next: `${name} has a long passphrase`})).status, 200);
	}
	party = (await dm.req("POST", "/api/parties", {name: "Planners", ruleset: "2024"})).data.party;
	const hero = (await bob.req("POST", "/api/characters", {data: newCharacter({name: "Bob's Hero"})})).data.character;
	assert.equal((await bob.req("POST", "/api/parties/join", {code: party.inviteCode, characterId: hero.id})).status, 200);
	for (let i = 0; i < 100 && !app.data.compendium; i++) await new Promise(r => setTimeout(r, 50));
});

after(async () => {
	await app.stop();
	delete process.env.FIVETOOLS_DIR;
});

test("a DM makes, changes and deletes a table", async () => {
	const made = await dm.req("POST", URL, {...rumors({name: " Rumors "}), extra: 1});
	assert.equal(made.status, 201);
	const [first] = made.data.rollTables;
	assert.deepEqual(first, {id: first.id, version: 1, ...rumors()});
	const changed = await dm.req("PUT", `${URL}/${first.id}`, {...rumors({name: "Gossip"}), version: 1});
	assert.deepEqual([changed.status, changed.data.rollTables], [200, [{...first, name: "Gossip", version: 2}]]);
	const late = await dm.req("PUT", `${URL}/${first.id}`, {...rumors(), version: 1});
	assert.deepEqual([late.status, late.data.error], [409, "conflict"], "a second tab with the old state does not overwrite");
	assert.deepEqual((await dm.req("DELETE", `${URL}/${first.id}`)).data.rollTables, []);
	assert.equal((await dm.req("DELETE", `${URL}/${first.id}`)).status, 404);
	assert.equal((await dm.req("DELETE", `${URL}/toString`)).status, 404);
});

test("nobody else gets a table: no player, no other DM and no admin", async () => {
	const made = await make(dm);
	for (const [client, status] of [[new Client(), 401], [bob, 404], [admin, 404]]) {
		assert.equal((await client.req("PUT", `${URL}/${made.id}`, {...rumors(), version: 1})).status, status);
		assert.equal((await client.req("DELETE", `${URL}/${made.id}`)).status, status);
		if (status === 404) assert.deepEqual(await list(client), []);
	}
	const at = `/api/parties/${party.id}`;
	const {roll} = (await dm.req("POST", `${at}/rolls`, {expression: "1d6", label: made.name, lines: made.lines, secret: true})).data;
	assert.match(roll.text, /vampire/);
	const urls = ["/api/parties", at, `${at}/log`, `${at}/notes`, `${at}/clocks`, `${at}/initiative`, `${at}/treasury`, URL, "/api/characters"];
	for (const url of urls) {
		const answer = await bob.req("GET", url);
		assert.equal(answer.status, 200, url);
		for (const secret of ["Rumors", "vampire", made.id]) assert.ok(!answer.buf.includes(secret), `${url}: ${secret}`);
	}
	// The DM shows the result. Then the players have its text, and nothing more of the table.
	assert.equal((await dm.req("POST", `${at}/rolls/${roll.id}/show`)).status, 200);
	const shown = (await bob.req("GET", `${at}/log`)).data.log.at(-1);
	assert.deepEqual([shown.label, shown.text], ["Rumors", roll.text]);
	assert.equal(JSON.stringify(shown).split("vampire").length, 2);
	assert.deepEqual(await list(dm), [made]);
	await clear(dm);
});

test("a change of a table sends no live event to the party", async () => {
	const events = [];
	const {publish, publishEach} = LiveHub.prototype;
	Object.assign(LiveHub.prototype, {publish: (...args) => events.push(args), publishEach: (...args) => events.push(args)});
	try {
		const made = await make(dm);
		await dm.req("PUT", `${URL}/${made.id}`, {...rumors(), version: 1});
		await clear(dm);
		assert.deepEqual(events, []);
		await dm.req("PUT", `/api/parties/${party.id}`, {name: "Planners"});
		assert.ok(events.length, "the test sees the events of a party");
	} finally {
		Object.assign(LiveHub.prototype, {publish, publishEach});
	}
});

test("wrong lines, and too many or too large tables, give a clear message", async () => {
	for (const body of ["[1]", "null", "5", "{bad", {}, {name: "x"}, rumors({name: ""}), rumors({lines: "1-6 A"}), rumors({lines: rumors().lines.slice(1)}), rumors({lines: [{min: 1, max: 4, text: "A"}, {min: 4, max: 6, text: "B"}]})]) assert.equal((await dm.req("POST", URL, body)).status, 400, JSON.stringify(body));
	const lines = Array.from({length: DM_TABLE_LIMITS.lines}, (_, i) => ({min: i + 1, max: i + 1, text: "x"}));
	assert.equal((await dm.req("POST", URL, rumors({lines}))).status, 201);
	assert.equal((await dm.req("POST", URL, rumors({lines: [...lines, {min: 101, max: 101, text: "x"}]}))).status, 400);
	assert.equal((await dm.req("POST", URL, rumors({more: "x".repeat(DM_TABLE_LIMITS.bodyBytes)}))).status, 413);
	const [one] = app.store.rollTables.all();
	for (let i = 1; i < DM_TABLE_LIMITS.tables; i++) app.store.rollTables.docs.set(`many${String(i).padStart(8, "0")}`, {...one, id: `many${String(i).padStart(8, "0")}`});
	const more = await dm.req("POST", URL, rumors());
	assert.deepEqual([more.status, more.data.error, /at most 100 roll tables/.test(more.data.message)], [400, "too_many", true]);
	assert.equal((await bob.req("POST", URL, rumors())).status, 201, "the limit is for each DM");
	await Promise.all([clear(dm), clear(bob)]);
	assert.equal(app.store.rollTables.all().length, 0);
});

test("the tables are on the disk and come back after a restart", async () => {
	const made = await make(dm);
	const again = new Store(storageDir);
	await again.init();
	assert.deepEqual(again.rollTables.all(), [app.store.rollTables.get(made.id)]);
	assert.equal(JSON.parse(await fs.readFile(path.join(storageDir, "rollTables", `${made.id}.json`), "utf8")).data.name, "Rumors");
	await clear(dm);
});

test("the backup of the server has the tables, and a backup without them still loads", async () => {
	const unpack = buf => JSON.parse(zlib.gunzipSync(buf));
	const pack = b => {
		b.sha256 = crypto.createHash("sha256").update(JSON.stringify(b.data)).digest("hex");
		return zlib.gzipSync(Buffer.from(JSON.stringify(b)));
	};
	const backup = async () => (await admin.req("GET", "/api/admin/backup")).buf;
	const preview = file => admin.req("POST", "/api/admin/restore/preview", file);
	const restore = async file => {
		const {summary, confirm} = (await preview(file)).data;
		assert.equal((await admin.req("POST", `/api/admin/restore/apply?confirm=${confirm}`, file)).status, 200);
		return summary;
	};
	const old = await backup();
	assert.equal("rollTables" in unpack(old).data, false, "a server from before the tables can read a bundle without one");
	const made = await make(dm);
	const file = await backup();
	const saved = app.store.rollTables.get(made.id);
	assert.deepEqual([unpack(file).counts.rollTables, unpack(file).data.rollTables], [1, [saved]]);
	assert.deepEqual((await restore(file)).rollTables, {inBundle: 1, added: 0, identical: 1, overwritten: []});
	assert.deepEqual((await restore(old)).rollTables, {inBundle: 0, added: 0, identical: 0, overwritten: []});
	assert.deepEqual(app.store.rollTables.all(), [saved], "a restore deletes nothing");

	await dm.req("PUT", `${URL}/${made.id}`, {...rumors({name: "Changed"}), version: 1});
	const summary = await restore(file);
	assert.deepEqual(summary.rollTables, {inBundle: 1, added: 0, identical: 0, overwritten: [{id: made.id}]});
	assert.ok(!JSON.stringify(summary).includes("Rumors"), "the admin does not see the name");
	await clear(dm);
	assert.equal((await restore(file)).rollTables.added, 1);
	assert.deepEqual(await list(dm), [made]);

	const forged = async change => {
		const b = unpack(file);
		b.data.rollTables = change(b.data.rollTables);
		return (await preview(pack(b))).status;
	};
	assert.equal(await forged(x => x), 200);
	for (const change of [() => ({}), () => null, () => [5], ([x]) => [x, x], ([x]) => [{...x, id: "../x"}], ([x]) => [{...x, ownerId: "nobody00"}], ([x]) => [{...x, version: 0}], ([x]) => [{...x, updatedAt: "never"}], ([x]) => [{...x, data: {...x.data, lines: []}}],
		([x]) => Array.from({length: 101}, (_, i) => ({...x, id: `many${String(i).padStart(8, "0")}`}))]) assert.equal(await forged(change), 400, String(change));
	await clear(dm);
});
