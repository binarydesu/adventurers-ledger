// The trash over the real HTTP server: who sees it, how long it keeps a thing, and that it is on the disk.
import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import {promisify} from "node:util";
import {gunzipSync} from "node:zlib";
import {tempDir} from "../helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {loadConfig} from "../../server/config.js";
import {createServer} from "../../server/index.js";
import {TRASH_DAYS, TRASH_MAX} from "../../server/trash.js";
import {newCharacter} from "../../shared/character.js";

const DAY = 86400e3;
let app;
let base;
let cfg;

class Client {
	async req (method, url, body) {
		const res = await fetch(base + url, {method, headers: {"X-Requested-With": "ledger", "Content-Type": "application/json", ...(this.cookie ? {Cookie: this.cookie} : {})}, body: body === undefined ? undefined : JSON.stringify(body)});
		if (res.headers.get("set-cookie")) this.cookie = res.headers.get("set-cookie").split(";")[0];
		if (res.headers.get("content-type") === "application/gzip") return {status: res.status, buf: Buffer.from(await res.arrayBuffer())};
		return {status: res.status, data: await res.json().catch(() => null)};
	}

	async ok (method, url, body) {
		const r = await this.req(method, url, body);
		assert.ok(r.status < 300, `${method} ${url}: ${r.status} ${JSON.stringify(r.data)}`);
		return r.data;
	}

	async create (name) {
		return (await this.ok("POST", "/api/characters", {data: {...newCharacter({name}), journal: [{id: "entry001", title: "Mine", text: "Only for me"}]}, summary: {level: 1, classes: "Wizard 1"}})).character;
	}

	async names () {
		return (await this.ok("GET", "/api/trash")).characters.map(c => c.name);
	}
}

const start = async () => {
	app = await createServer(cfg, {log: () => {}});
	base = `http://127.0.0.1:${(await app.start()).port}`;
};
const [admin, alice, bob] = [new Client(), new Client(), new Client()];

before(async () => {
	const fx = await writeFixtures(await tempDir("ledger-trash-fx-"));
	process.env.FIVETOOLS_DIR = fx;
	const storageDir = await tempDir("ledger-trash-st-");
	cfg = {...loadConfig({}), storageDir, cacheDir: path.join(storageDir, "cache"), staticDir: path.join(fx, "no-static"), port: 0, host: "127.0.0.1", logRequests: false};
	await start();
	await admin.ok("POST", "/api/setup", {username: "admin", password: "correct horse battery"});
	await admin.ok("PUT", "/api/admin/settings", {registration: "open"});
	await alice.ok("POST", "/api/register", {username: "alice", password: "alice has a password"});
	await bob.ok("POST", "/api/register", {username: "bob", password: "bob has a password"});
});

after(async () => {
	await app.stop();
	delete process.env.FIVETOOLS_DIR;
});

test("a deleted character is only in the trash of its owner, and comes back as it was, without a party", async () => {
	const {party} = await admin.ok("POST", "/api/parties", {name: "The Party", ruleset: "2024"});
	const hero = await alice.create("Ada");
	await alice.ok("POST", "/api/parties/join", {code: party.inviteCode, characterId: hero.id});
	const before = (await alice.ok("GET", `/api/characters/${hero.id}`)).character;
	const deletedAt = Date.now();
	await alice.ok("DELETE", `/api/characters/${hero.id}`);

	assert.equal((await alice.req("GET", `/api/characters/${hero.id}`)).status, 404);
	assert.deepEqual((await alice.ok("GET", "/api/characters")).characters, []);
	assert.deepEqual((await admin.ok("GET", `/api/parties/${party.id}`)).party.members, []);
	assert.equal((await admin.ok("GET", "/api/admin/status")).characters, 0);
	assert.equal((await alice.req("POST", "/api/parties/join", {code: party.inviteCode, characterId: hero.id})).status, 404);

	const {characters: [row]} = await alice.ok("GET", "/api/trash");
	assert.equal(row.name, "Ada");
	assert.equal(row.summary.classes, "Wizard 1");
	assert.ok(Math.abs(Date.parse(row.until) - deletedAt - TRASH_DAYS * DAY) < 60e3);
	for (const other of [admin, bob]) {
		assert.deepEqual(await other.names(), []);
		assert.equal((await other.req("POST", `/api/trash/${row.id}/restore`)).status, 404);
		assert.equal((await other.req("DELETE", `/api/trash/${row.id}`)).status, 404);
	}
	assert.equal((await new Client().req("GET", "/api/trash")).status, 401);

	await alice.ok("POST", `/api/trash/${row.id}/restore`);
	const back = (await alice.ok("GET", `/api/characters/${hero.id}`)).character;
	assert.deepEqual(back.data, before.data);
	assert.equal(back.updatedAt, before.updatedAt);
	assert.equal(back.partyId, null);
	assert.deepEqual(await alice.names(), []);
	assert.equal((await alice.req("POST", `/api/trash/${row.id}/restore`)).status, 404);
	await alice.ok("POST", "/api/parties/join", {code: party.inviteCode, characterId: hero.id});
	await alice.ok("DELETE", `/api/characters/${hero.id}?final=1`);
	assert.deepEqual(await alice.names(), [], "a final deletion needs no trash");
	assert.deepEqual((await admin.ok("GET", `/api/parties/${party.id}`)).party.members, []);
});

test("the trash is on the disk: it is there after a restart, and what is deleted for good is not", async () => {
	const [keep, gone] = [await alice.create("Keep"), await alice.create("Gone")];
	await alice.ok("DELETE", `/api/characters/${keep.id}`);
	await alice.ok("DELETE", `/api/characters/${gone.id}`);
	const {characters} = await alice.ok("GET", "/api/trash");
	assert.deepEqual(characters.map(c => c.name), ["Gone", "Keep"], "the newest one is first");
	await alice.ok("DELETE", `/api/trash/${characters[0].id}`);
	await app.stop();
	await start();
	assert.deepEqual(await alice.names(), ["Keep"]);
	assert.equal((await alice.req("GET", `/api/characters/${keep.id}`)).status, 404);
	await alice.ok("POST", `/api/trash/${characters[1].id}/restore`);
	await app.stop();
	await start();
	assert.deepEqual(await alice.names(), []);
	assert.equal((await alice.ok("GET", `/api/characters/${keep.id}`)).character.name, "Keep");
	await alice.ok("DELETE", `/api/characters/${keep.id}?final=1`);
});

test("after 30 days, a character is gone, also from the disk", async () => {
	const {id} = await alice.create("Old");
	await alice.ok("DELETE", `/api/characters/${id}`);
	const [item] = app.store.trash.all();
	const age = days => app.store.trash.put({...item, deletedAt: new Date(Date.now() - days * DAY).toISOString()});
	await age(TRASH_DAYS - 0.1);
	assert.deepEqual(await alice.names(), ["Old"]);
	await age(TRASH_DAYS + 0.1);
	assert.equal((await alice.req("POST", `/api/trash/${item.id}/restore`)).status, 404);
	assert.deepEqual(await alice.names(), []);
	assert.deepEqual(await fs.readdir(path.join(cfg.storageDir, "trash")), []);
	// Nobody opens the page: the start of the server does it too.
	await age(TRASH_DAYS + 0.1);
	await app.stop();
	await start();
	assert.deepEqual(app.store.trash.all(), []);
});

test("a full trash drops its oldest character, and no trash of somebody else", async () => {
	const {id} = await bob.create("Of Bob");
	await bob.ok("DELETE", `/api/characters/${id}`);
	const owner = app.store.trash.all()[0].ownerId;
	for (let i = 1; i < TRASH_MAX; i++) await app.store.trash.put({...app.store.trash.all()[0], id: `filler${String(i).padStart(4, "0")}`, deletedAt: new Date(Date.now() - (TRASH_MAX - i) * 60e3).toISOString()});
	const {id: more} = await bob.create("One More");
	const other = await alice.create("Of Alice");
	await alice.ok("DELETE", `/api/characters/${other.id}`);
	assert.ok(app.store.trash.get("filler0001"));
	await bob.ok("DELETE", `/api/characters/${more}`);
	assert.equal(app.store.trash.all().filter(x => x.ownerId === owner).length, TRASH_MAX);
	assert.equal(app.store.trash.get("filler0001"), null);
	assert.equal((await bob.names())[0], "One More");
	assert.deepEqual(await alice.names(), ["Of Alice"]);
	for (const x of app.store.trash.all()) await app.store.trash.delete(x.id);
});

test("the trash does not count for the limit of 200, but a restore needs a free place", async () => {
	const {id} = await bob.create("Number 1");
	const doc = app.store.characters.get(id);
	await bob.ok("DELETE", `/api/characters/${id}`);
	const fill = Array.from({length: 200}, (_, i) => `many${String(i).padStart(4, "0")}`);
	for (const x of fill) app.store.characters.docs.set(x, {...doc, id: x});
	const [row] = (await bob.ok("GET", "/api/trash")).characters;
	const full = await bob.req("POST", `/api/trash/${row.id}/restore`);
	assert.deepEqual([full.status, full.data.error], [400, "too_many"]);
	assert.deepEqual(await bob.names(), ["Number 1"]);
	app.store.characters.docs.delete(fill[0]);
	await bob.create("Number 200");
	for (const c of app.store.characters.all()) if (c.ownerId === doc.ownerId) await app.store.characters.delete(c.id);
	await bob.ok("DELETE", `/api/trash/${row.id}`);
});

test("no backup has the trash, and a restore of a backup does not empty it", async () => {
	const {id} = await alice.create("In The Backup");
	const first = (await admin.req("GET", "/api/admin/backup")).buf;
	await alice.ok("DELETE", `/api/characters/${id}`);
	const second = (await admin.req("GET", "/api/admin/backup")).buf;
	assert.match(gunzipSync(first).toString(), /In The Backup/);
	assert.doesNotMatch(gunzipSync(second).toString(), /In The Backup|trash/);
	const post = (url, buf) => fetch(base + url, {method: "POST", headers: {"X-Requested-With": "ledger", "Content-Type": "application/gzip", Cookie: admin.cookie}, body: buf});
	const {confirm} = await (await post("/api/admin/restore/preview", first)).json();
	assert.equal((await post(`/api/admin/restore/apply?confirm=${confirm}`, first)).status, 200);
	for (const f of await fs.readdir(path.join(cfg.storageDir, "pre-restore"))) assert.doesNotMatch(gunzipSync(await fs.readFile(path.join(cfg.storageDir, "pre-restore", f))).toString(), /In The Backup/);

	// The character is there again, so the one from the trash comes back beside it.
	const [row] = (await alice.ok("GET", "/api/trash")).characters;
	const {character} = await alice.ok("POST", `/api/trash/${row.id}/restore`);
	assert.notEqual(character.id, id);
	assert.deepEqual((await alice.ok("GET", "/api/characters")).characters.map(c => c.name), ["In The Backup", "In The Backup"]);

	await alice.ok("DELETE", `/api/characters/${character.id}`);
	const out = await tempDir("ledger-trash-copy-");
	await promisify(execFile)(process.execPath, [new URL("../../scripts/backup.mjs", import.meta.url).pathname, "--storage", cfg.storageDir, "--out", out]);
	const [copy] = await fs.readdir(out);
	const parts = await fs.readdir(path.join(out, copy));
	assert.ok(parts.includes("characters"));
	assert.ok(!parts.includes("trash"));
});

test("two clicks on Delete at the same time give one character in the trash", async () => {
	const {id} = await bob.create("Twice");
	const answers = await Promise.all([1, 2, 3].map(() => bob.req("DELETE", `/api/characters/${id}`)));
	assert.deepEqual(answers.map(a => a.status).sort(), [200, 404, 404]);
	assert.deepEqual(await bob.names(), ["Twice"]);
	const [{id: item}] = (await bob.ok("GET", "/api/trash")).characters;
	const back = await Promise.all([1, 2].map(() => bob.req("POST", `/api/trash/${item}/restore`)));
	assert.deepEqual(back.map(a => a.status).sort(), [200, 404]);
	assert.equal((await bob.ok("GET", "/api/characters")).characters.length, 1);
});
