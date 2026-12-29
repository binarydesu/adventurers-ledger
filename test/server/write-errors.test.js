// The disk does not take a change: the answer says so, and the memory has only what is on the disk.
import {test, before, after, beforeEach, afterEach} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {tempDir} from "../helpers/helpers.mjs";
import {loadConfig} from "../../server/config.js";
import {createServer} from "../../server/index.js";
import {newCharacter} from "../../shared/character.js";

let app;
let base;
let cfg;
let cookie;
let blocked = null; // the folder or file that takes no change
const {rename} = fs;
const {error} = console;

const start = async () => {
	app = await createServer(cfg, {log: () => {}});
	base = `http://127.0.0.1:${(await app.start()).port}`;
};
async function req (method, url, body) {
	const res = await fetch(base + url, {method, headers: {"X-Requested-With": "ledger", "Content-Type": "application/json", ...(cookie ? {Cookie: cookie} : {})}, body: body === undefined ? undefined : JSON.stringify(body)});
	if (res.headers.get("set-cookie")) cookie = res.headers.get("set-cookie").split(";")[0];
	return {status: res.status, data: await res.json().catch(() => null)};
}
const create = async (name, more) => (await req("POST", "/api/characters", {data: newCharacter({name}), summary: {level: 1}, ...more})).data.character;
const names = async () => (await req("GET", "/api/characters")).data.characters.map(c => c.name).sort();
const login = async () => {
	cookie = null;
	assert.equal((await req("POST", "/api/login", {username: "admin", password: "correct horse battery"})).status, 200);
};
const restart = async () => {
	blocked = null;
	await app.stop();
	await start();
};

before(async () => {
	const storageDir = await tempDir("ledger-write-");
	cfg = {...loadConfig({}), storageDir, cacheDir: path.join(storageDir, "cache"), staticDir: path.join(storageDir, "no-static"), port: 0, host: "127.0.0.1", logRequests: false};
	await start();
	assert.equal((await req("POST", "/api/setup", {username: "admin", password: "correct horse battery"})).status, 201);
});
after(() => app.stop());
beforeEach(() => {
	console.error = () => {};
	fs.rename = async (from, to) => {
		if (blocked && to.includes(blocked)) throw Object.assign(new Error("no space left on device"), {code: "ENOSPC"});
		return rename(from, to);
	};
});
afterEach(() => {
	fs.rename = rename;
	console.error = error;
	blocked = null;
});

const notSaved = r => assert.deepEqual([r.status, r.data.error], [500, "not_saved"]);

test("a new document that is not on the disk is not in the list", async () => {
	blocked = `${path.sep}characters${path.sep}`;
	notSaved(await req("POST", "/api/characters", {data: newCharacter({name: "Lost"}), summary: {level: 1}}));
	assert.deepEqual(await names(), []);
	blocked = `${path.sep}parties${path.sep}`;
	notSaved(await req("POST", "/api/parties", {name: "Lost", ruleset: "2024"}));
	assert.deepEqual((await req("GET", "/api/parties")).data.parties, []);
});

test("a change that is not on the disk can be sent again", async () => {
	const {id, version} = await create("Kept");
	const change = {version, sender: "sender0001", changes: [{field: "name", value: "New name", age: 0}]};
	blocked = id;
	notSaved(await req("PATCH", `/api/characters/${id}`, change));
	assert.deepEqual(await names(), ["Kept"]);
	blocked = null;
	assert.equal((await req("PATCH", `/api/characters/${id}`, change)).status, 200);
	await restart();
	assert.deepEqual(await names(), ["New name"]);
});

test("a deleted character stays when the trash does not get it", async () => {
	const {id} = await create("Hero");
	const party = (await req("POST", "/api/parties", {name: "Group", ruleset: "2024"})).data.party;
	assert.equal((await req("POST", "/api/parties/join", {partyId: party.id, characterId: id})).status, 200);
	blocked = `${path.sep}trash${path.sep}`;
	notSaved(await req("DELETE", `/api/characters/${id}`));
	const members = async () => (await req("GET", `/api/parties/${party.id}`)).data.party.members.map(m => m.name);
	assert.deepEqual(await members(), ["Hero"]);
	notSaved(await req("DELETE", `/api/parties/${party.id}`));
	assert.deepEqual(await members(), ["Hero"]);
	assert.deepEqual((await req("GET", "/api/trash")).data, {characters: [], parties: []});
	await restart();
	assert.deepEqual(await members(), ["Hero"]);
	assert.equal((await req("GET", `/api/characters/${id}`)).data.character.partyId, party.id);
	assert.equal((await req("DELETE", `/api/parties/${party.id}`)).status, 200);
	assert.equal((await req("DELETE", `/api/characters/${id}`)).status, 200);
	assert.deepEqual((await req("GET", "/api/trash")).data.characters.map(c => c.name), ["Hero"]);
});

test("a second try works after a join or a leave that only one of the two documents got", async () => {
	const {id} = await create("Guest");
	const party = (await req("POST", "/api/parties", {name: "Table", ruleset: "2024"})).data.party;
	const state = async () => [(await req("GET", `/api/parties/${party.id}`)).data.party.members.map(m => m.name), (await req("GET", `/api/characters/${id}`)).data.character.partyId];
	const both = async (url, body, before, after) => {
		for (const file of [id, party.id]) {
			blocked = file;
			notSaved(await req("POST", url, body));
			blocked = null;
			assert.deepEqual(await state(), before, `${url} without ${file === id ? "the character" : "the party"}`);
		}
		assert.equal((await req("POST", url, body)).status, 200);
		assert.deepEqual(await state(), after);
		await restart();
		assert.deepEqual(await state(), after);
	};
	await both("/api/parties/join", {partyId: party.id, characterId: id}, [[], null], [["Guest"], party.id]);
	await both(`/api/parties/${party.id}/leave`, {characterId: id}, [["Guest"], party.id], [[], null]);
});

test("a password that is not on the disk is not the new one, and a login works with a full disk", async () => {
	blocked = "users.json";
	notSaved(await req("POST", "/api/account/password", {current: "correct horse battery", next: "another long password"}));
	blocked = "sessions.json";
	await login();
	assert.ok((await names()).length);
	blocked = null;
	await login(); // the next test starts the server again, and this login is on the disk
});

test("a document stays in the memory when the whole folder is away for some time", async () => {
	const {id, version} = await create("Away");
	const dir = path.join(cfg.storageDir, "characters");
	await rename(dir, `${dir}-away`);
	const change = {version, sender: "sender0002", changes: [{field: "name", value: "Back", age: 0}]};
	notSaved(await req("PATCH", `/api/characters/${id}`, change));
	assert.ok((await names()).includes("Back"));
	await rename(`${dir}-away`, dir);
	// The memory has the change already, but the next try still writes it.
	assert.equal((await req("PATCH", `/api/characters/${id}`, change)).status, 200);
	await restart();
	assert.ok((await names()).includes("Back"));
});

test("a damaged file of the accounts or the settings stops the start and stays as it is", async () => {
	await app.stop();
	for (const [name, text] of [["users.json", "{\"users\": [,]}"], ["users.json", "{}"], ["settings.json", "{\"a\": "]]) {
		const file = path.join(cfg.storageDir, name);
		const good = await fs.readFile(file, "utf8").catch(() => null);
		await fs.writeFile(file, text);
		await assert.rejects(createServer(cfg, {log: () => {}}), e => e.message.includes(file));
		assert.equal(await fs.readFile(file, "utf8"), text);
		if (good === null) await fs.rm(file);
		else await fs.writeFile(file, good);
	}
	await fs.writeFile(path.join(cfg.storageDir, "sessions.json"), "{");
	await start();
	await login();
});
