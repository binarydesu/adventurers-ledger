// The NPCs of a DM: they belong to one user, no other user gets anything of them, versions, limits and the backup.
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
import {NPC_LIMITS, npcFromStat} from "../../shared/npc/npc.js";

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
const npc = (more = {}) => ({name: "Mira the Mole", note: "She is the murderer", cr: "2", str: 14, ac: [15], hp: {average: 22}, action: [{name: "Stab", entries: ["{@damage 1d6}"]}], ...more});
const make = async (client, more) => (await client.req("POST", "/api/npcs", {data: npc(more)})).data.npc;
const clear = async client => {
	for (const x of (await client.req("GET", "/api/npcs")).data.npcs) await client.req("DELETE", `/api/npcs/${x.id}`);
};

before(async () => {
	const fx = await writeFixtures(await tempDir("ledger-npc-fx-"));
	process.env.FIVETOOLS_DIR = fx;
	storageDir = await tempDir("ledger-npc-st-");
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

test("a DM copies a monster, changes the copy and deletes it", async () => {
	const {monster} = (await dm.req("GET", "/api/data/monster?k=test%20goblin%7Ctst")).data;
	const made = await dm.req("POST", "/api/npcs", {data: npcFromStat(monster, {ruleset: "2014"})});
	assert.equal(made.status, 201);
	const first = made.data.npc;
	assert.deepEqual([first.version, first.data.name, first.data.from.key], [1, "Test Goblin", "test goblin|tst"]);
	const {updatedAt, ...row} = made.data.npcs[0];
	assert.ok(Date.parse(updatedAt));
	assert.deepEqual(row, {id: first.id, version: 1, ruleset: "2014", name: "Test Goblin", size: monster.size, type: monster.type, cr: "1/4", ac: 15, hp: 7, init: 2, legendary: false});
	const changed = await dm.req("PUT", `/api/npcs/${first.id}`, {version: 1, data: {...first.data, name: "Snik", str: 18}});
	assert.deepEqual([changed.status, changed.data.npc.version, changed.data.npcs[0].name], [200, 2, "Snik"]);
	assert.deepEqual((await dm.req("GET", `/api/npcs/${first.id}`)).data.npc.data, {...first.data, name: "Snik", str: 18});
	const late = await dm.req("PUT", `/api/npcs/${first.id}`, {version: 1, data: first.data});
	assert.deepEqual([late.status, late.data.error], [409, "conflict"], "a second tab with the old state does not overwrite");
	assert.equal((await dm.req("GET", `/api/npcs/${first.id}`)).data.npc.data.name, "Snik");
	assert.deepEqual((await dm.req("DELETE", `/api/npcs/${first.id}`)).data.npcs, []);
	assert.equal((await dm.req("DELETE", `/api/npcs/${first.id}`)).status, 404);
	assert.equal((await dm.req("GET", "/api/npcs/toString")).status, 404);
});

test("nobody else gets an NPC: no player, no other DM and no admin", async () => {
	const made = await make(dm);
	for (const [client, status] of [[new Client(), 401], [bob, 404], [admin, 404]]) {
		assert.equal((await client.req("GET", `/api/npcs/${made.id}`)).status, status);
		assert.equal((await client.req("PUT", `/api/npcs/${made.id}`, {version: 1, data: npc()})).status, status);
		assert.equal((await client.req("DELETE", `/api/npcs/${made.id}`)).status, status);
		if (status === 404) assert.deepEqual((await client.req("GET", "/api/npcs")).data, {npcs: []});
	}
	await make(bob, {name: "Bob's own"});
	assert.deepEqual((await dm.req("GET", "/api/npcs")).data.npcs.map(x => x.name), ["Mira the Mole"]);
	const urls = ["/api/parties", `/api/parties/${party.id}`, `/api/parties/${party.id}/log`, `/api/parties/${party.id}/notes`, `/api/parties/${party.id}/initiative`, `/api/parties/${party.id}/treasury`, "/api/npcs", "/api/characters", "/api/data/monsters?q=mira"];
	for (const url of urls) {
		const answer = await bob.req("GET", url);
		assert.equal(answer.status, 200, url);
		for (const secret of ["Mira the Mole", "murderer", made.id]) assert.ok(!answer.buf.includes(secret), `${url}: ${secret}`);
	}
	await clear(bob);
	assert.equal((await dm.req("GET", "/api/npcs")).data.npcs.length, 1);
	await clear(dm);
});

test("an NPC from before the computed values has all fields in the answer, with its own values", async () => {
	const made = await make(bob, {save: {str: "+9", dex: "+2"}, skill: {arcana: "+4"}, passive: 13});
	const doc = app.store.npcs.get(made.id);
	const {pb: _pb, prof: _prof, own: _own, initiative: _initiative, ...old} = doc.data;
	app.store.npcs.docs.set(made.id, {...doc, data: old});
	const {data} = (await bob.req("GET", `/api/npcs/${made.id}`)).data.npc;
	assert.deepEqual(data, doc.data);
	assert.deepEqual([data.save, data.skill, data.passive, data.hp.average, data.own], [{str: "+9", dex: "+2"}, {arcana: "+4"}, 13, 22, ["save.str", "passive", "hp"]]);
	const {npc: stronger} = (await bob.req("PUT", `/api/npcs/${made.id}`, {version: 1, data: {...data, cr: "9", str: 20}})).data;
	assert.deepEqual([stronger.data.pb, stronger.data.save, stronger.data.skill], [4, {str: "+9", dex: "+4"}, {arcana: "+8"}]);
	assert.equal((await bob.req("POST", "/api/npcs", {data: npc({own: [], pb: "x"})})).status, 400);
	await clear(bob);
});

test("a sidekick has its class and its level in the list, and a wrong one is refused", async () => {
	// Not the user of the other tests, because the server counts the requests of each user.
	const sidekick = {class: {key: "gone|gone", name: "Lamp Bearer"}, levels: Array.from({length: 5}, () => ({hp: null})), spells: [], parties: [{id: party.id}]};
	const {status, data} = await admin.req("POST", "/api/npcs", {data: npc({own: [], hp: {formula: "7d8"}, sidekick})});
	assert.deepEqual([status, data.npcs[0].sidekick, data.npc.data.sidekick], [201, {name: "Lamp Bearer", level: 5, key: "gone|gone", parties: [party.id]}, sidekick], "without the class in the data");
	assert.deepEqual([data.npc.data.pb, data.npcs[0].hp], [3, 9 + 5 * 5], "two hit dice of its own, and five averages");
	assert.equal((await admin.req("POST", "/api/npcs", {data: npc({sidekick: {...sidekick, levels: []}})})).status, 400);
	await clear(admin);
});

test("a change of an NPC sends no live event to the party", async () => {
	const events = [];
	const {publish, publishEach} = LiveHub.prototype;
	Object.assign(LiveHub.prototype, {publish: (...args) => events.push(args), publishEach: (...args) => events.push(args)});
	try {
		const made = await make(dm);
		await dm.req("PUT", `/api/npcs/${made.id}`, {version: 1, data: made.data});
		await clear(dm);
		assert.deepEqual(events, []);
		await dm.req("PUT", `/api/parties/${party.id}`, {name: "Planners"});
		assert.ok(events.length, "the test sees the events of a party");
	} finally {
		Object.assign(LiveHub.prototype, {publish, publishEach});
	}
});

test("wrong fields, and too many or too large NPCs, give a clear message", async () => {
	for (const body of ["[1]", "null", "5", "{bad", {}, {data: null}, {data: {}}, {data: npc({str: "14"})}]) assert.equal((await dm.req("POST", "/api/npcs", body)).status, 400, JSON.stringify(body));
	const large = await dm.req("POST", "/api/npcs", {data: npc({trait: Array.from({length: 9}, () => ({name: "x", entries: ["x".repeat(2900)]}))})});
	assert.deepEqual([large.status, /characters together/.test(large.data.message)], [400, true]);
	assert.equal((await dm.req("POST", "/api/npcs", {data: npc({note: "x".repeat(NPC_LIMITS.bodyBytes)})})).status, 413);
	const made = await make(dm);
	for (let i = 1; i < NPC_LIMITS.npcs; i++) await app.store.npcs.docs.set(`many${String(i).padStart(8, "0")}`, {...app.store.npcs.get(made.id), id: `many${String(i).padStart(8, "0")}`});
	const more = await dm.req("POST", "/api/npcs", {data: npc()});
	assert.deepEqual([more.status, more.data.error, /at most 200 NPCs/.test(more.data.message)], [400, "too_many", true]);
	assert.equal((await bob.req("POST", "/api/npcs", {data: npc()})).status, 201, "the limit is for each DM");
	await Promise.all([clear(dm), clear(bob)]);
	assert.equal(app.store.npcs.all().length, 0);
});

test("the NPCs are on the disk and come back after a restart", async () => {
	const made = await make(dm);
	const again = new Store(storageDir);
	await again.init();
	assert.deepEqual(again.npcs.all(), [app.store.npcs.get(made.id)]);
	assert.equal(JSON.parse(await fs.readFile(path.join(storageDir, "npcs", `${made.id}.json`), "utf8")).data.note, "She is the murderer");
	await clear(dm);
});

test("the backup of the server has the NPCs, and a backup without them still loads", async () => {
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
	assert.equal("npcs" in unpack(old).data, false, "a server from before the NPCs can read a bundle without one");

	const made = await make(dm);
	const file = await backup();
	const saved = app.store.npcs.get(made.id);
	assert.deepEqual([unpack(file).counts.npcs, unpack(file).data.npcs], [1, [saved]]);
	assert.deepEqual((await restore(file)).npcs, {inBundle: 1, added: 0, identical: 1, overwritten: []});
	assert.deepEqual((await restore(old)).npcs, {inBundle: 0, added: 0, identical: 0, overwritten: []});
	assert.deepEqual(app.store.npcs.all(), [saved], "a restore deletes nothing");

	await dm.req("PUT", `/api/npcs/${made.id}`, {version: 1, data: npc({name: "Changed"})});
	const summary = await restore(file);
	assert.deepEqual(summary.npcs, {inBundle: 1, added: 0, identical: 0, overwritten: [{id: made.id}]});
	assert.ok(!JSON.stringify(summary).includes("Mira"), "the admin does not see the name");
	assert.deepEqual(app.store.npcs.all(), [saved]);
	await clear(dm);
	assert.equal((await restore(file)).npcs.added, 1);
	assert.equal((await dm.req("GET", `/api/npcs/${made.id}`)).data.npc.data.note, "She is the murderer");
	assert.equal((await admin.req("GET", `/api/npcs/${made.id}`)).status, 404);

	const forged = async change => {
		const b = unpack(file);
		b.data.npcs = change(b.data.npcs);
		return (await preview(pack(b))).status;
	};
	assert.equal(await forged(x => x), 200);
	for (const change of [() => ({}), () => null, () => [5], ([x]) => [x, x], ([x]) => [{...x, id: "../x"}], ([x]) => [{...x, ownerId: "nobody00"}], ([x]) => [{...x, version: 0}], ([x]) => [{...x, updatedAt: "never"}], ([x]) => [{...x, data: {name: ""}}],
		([x]) => Array.from({length: 201}, (_, i) => ({...x, id: `many${String(i).padStart(8, "0")}`}))]) assert.equal(await forged(change), 400, String(change));
	await clear(dm);
});
