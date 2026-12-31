// Integration tests: real HTTP server against synthetic 5etools data, with a focus on security behaviour.
import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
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

	async req (method, url, {body, headers = {}, raw = false} = {}) {
		const h = {"X-Requested-With": "ledger", ...headers};
		if (body !== undefined && !h["Content-Type"]) h["Content-Type"] = "application/json";
		if (this.cookie) h.Cookie = this.cookie;
		const res = await fetch(base + url, {method, headers: h, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body), redirect: "manual"});
		const sc = res.headers.get("set-cookie");
		if (sc) this.cookie = sc.split(";")[0];
		this.lastSetCookie = sc;
		if (raw) return res;
		let data = null;
		try {
			data = await res.json();
		} catch { /* not json */ }
		return {status: res.status, data, headers: res.headers};
	}
}

async function waitReady (c) {
	// Up to 30 s: a rebuild runs in a child process and can be slow on a busy CI machine.
	for (let i = 0; i < 600; i++) {
		const r = await c.req("GET", "/api/session");
		if (r.data?.data === "ready") return;
		await new Promise(res => setTimeout(res, 50));
	}
	throw new Error("data not ready");
}

const admin = new Client();
const alice = new Client();
const bob = new Client();
const cara = new Client();

before(async () => {
	const fx = await writeFixtures(await tempDir("ledger-srv-fx-"));
	process.env.FIVETOOLS_DIR = fx;
	const cfg = {...loadConfig({}), storageDir: await tempDir("ledger-srv-st-"), staticDir: path.join(fx, "no-static"), port: 0, host: "127.0.0.1", logRequests: false};
	cfg.cacheDir = path.join(cfg.storageDir, "cache");
	app = await createServer(cfg, {log: () => {}});
	const addr = await app.start();
	base = `http://127.0.0.1:${addr.port}`;
	await waitReady(admin);
});

after(async () => {
	await app.stop();
	delete process.env.FIVETOOLS_DIR;
});

test("security headers are set", async () => {
	const r = await admin.req("GET", "/api/health");
	assert.match(r.headers.get("content-security-policy"), /default-src 'self'/);
	assert.match(r.headers.get("content-security-policy"), /frame-ancestors 'none'/);
	assert.equal(r.headers.get("x-content-type-options"), "nosniff");
	assert.equal(r.headers.get("x-frame-options"), "DENY");
	assert.equal(r.headers.get("referrer-policy"), "no-referrer");
	assert.equal(r.headers.get("cache-control"), "no-store");
});

test("CSRF defences reject cross-site style requests", async () => {
	const noHeader = await fetch(`${base}/api/login`, {method: "POST", headers: {"Content-Type": "application/json"}, body: "{}"});
	assert.equal(noHeader.status, 403);
	const wrongOrigin = await admin.req("POST", "/api/login", {body: {}, headers: {Origin: "https://evil.example"}});
	assert.equal(wrongOrigin.status, 403);
	const crossSite = await admin.req("POST", "/api/login", {body: {}, headers: {"Sec-Fetch-Site": "cross-site"}});
	assert.equal(crossSite.status, 403);
	const form = await admin.req("POST", "/api/login", {body: "username=a&password=b", headers: {"Content-Type": "application/x-www-form-urlencoded"}});
	assert.equal(form.status, 415);
});

test("setup creates the admin once (loopback needs no token)", async () => {
	const weak = await admin.req("POST", "/api/setup", {body: {username: "gm", password: "short"}});
	assert.equal(weak.status, 400);
	const r = await admin.req("POST", "/api/setup", {body: {username: "gamemaster", password: "correct horse battery"}});
	assert.equal(r.status, 201);
	assert.equal(r.data.user.role, "admin");
	assert.match(admin.lastSetCookie, /HttpOnly/);
	assert.match(admin.lastSetCookie, /SameSite=Strict/);
	assert.doesNotMatch(admin.lastSetCookie, /Secure/, "plain http on localhost: no Secure flag");
	const again = await new Client().req("POST", "/api/setup", {body: {username: "other", password: "correct horse battery"}});
	assert.equal(again.status, 409);
});

test("login errors are generic and rate limited", async () => {
	const c = new Client();
	const unknown = await c.req("POST", "/api/login", {body: {username: "nobody", password: "whatever12345"}});
	const wrong = await c.req("POST", "/api/login", {body: {username: "gamemaster", password: "whatever12345"}});
	assert.equal(unknown.status, 401);
	assert.equal(wrong.status, 401);
	assert.equal(unknown.data.message, wrong.data.message);
	let limited = false;
	for (let i = 0; i < 10 && !limited; i++) limited = (await c.req("POST", "/api/login", {body: {username: "gamemaster", password: "x"}})).status === 429;
	assert.ok(limited, "rate limit kicks in");
});

test("accounts created by the admin must change their password first", async () => {
	for (const [client, name] of [[alice, "alice"], [bob, "bob"], [cara, "cara"]]) {
		const created = await admin.req("POST", "/api/admin/users", {body: {username: name}});
		assert.equal(created.status, 201);
		const login = await client.req("POST", "/api/login", {body: {username: name, password: created.data.tempPassword}});
		assert.equal(login.status, 200);
		const blocked = await client.req("GET", "/api/characters");
		assert.equal(blocked.status, 403);
		const pw = await client.req("POST", "/api/account/password", {body: {current: created.data.tempPassword, next: `${name} has a long passphrase`}});
		assert.equal(pw.status, 200);
		assert.equal((await client.req("GET", "/api/characters")).status, 200);
	}
	assert.equal((await alice.req("GET", "/api/admin/users")).status, 403, "non-admins cannot use admin endpoints");
});

let aliceChar;
let bobChar;

test("characters are private to their owner", async () => {
	const data = {...newCharacter({name: "Alice's Hero"}), levels: [{class: "fighter|tst", hp: null}]};
	const created = await alice.req("POST", "/api/characters", {body: {data}});
	assert.equal(created.status, 201);
	aliceChar = created.data.character;
	assert.equal((await bob.req("GET", `/api/characters/${aliceChar.id}`)).status, 404);
	assert.equal((await bob.req("PUT", `/api/characters/${aliceChar.id}`, {body: {data, version: 1}})).status, 404);
	assert.equal((await bob.req("DELETE", `/api/characters/${aliceChar.id}`)).status, 404);
	assert.equal((await bob.req("POST", `/api/characters/${aliceChar.id}/clone`)).status, 404);
	assert.equal((await bob.req("PATCH", `/api/characters/${aliceChar.id}/state`, {body: {state: {}}})).status, 404);
	const b = await bob.req("POST", "/api/characters", {body: {data: {...newCharacter({name: "Bob's Hero"})}}});
	bobChar = b.data.character;
});

test("character writes validate input and use optimistic versioning", async () => {
	const bad = await alice.req("POST", "/api/characters", {body: {data: {name: 123}}});
	assert.equal(bad.status, 400);
	const ok = await alice.req("PUT", `/api/characters/${aliceChar.id}`, {body: {data: {...newCharacter({name: "Renamed"})}, version: 1}});
	assert.equal(ok.status, 200);
	const stale = await alice.req("PUT", `/api/characters/${aliceChar.id}`, {body: {data: {...newCharacter({name: "Stale"})}, version: 1}});
	assert.equal(stale.status, 409);
	const big = await alice.req("POST", "/api/characters", {body: JSON.stringify({data: {name: "x", details: {notes: "y".repeat(3 * 1024 * 1024)}}})});
	assert.equal(big.status, 413);
	// A body without a length in its header: the server counts while it reads.
	const chunked = await new Promise((resolve, reject) => {
		const req = http.request(`${base}/api/characters`, {method: "POST", agent: false, headers: {"X-Requested-With": "ledger", "Content-Type": "application/json", Cookie: alice.cookie}}, res => {
			res.resume();
			resolve(res.statusCode);
		});
		req.on("error", reject);
		req.write(`{"data": {"name": "x", "notes": "${"y".repeat(2.5 * 1024 * 1024)}`);
		req.end('"}}');
	});
	assert.equal(chunked, 413);
	const broken = await alice.req("POST", "/api/characters", {body: "{not json"});
	assert.equal(broken.status, 400);
});

let party;
let caraChar;

test("party: a member cannot act as the DM", async () => {
	const p = await alice.req("POST", "/api/parties", {body: {name: "Table", ruleset: "2024", sourcePolicy: {mode: "whitelist", list: ["TST"]}}});
	assert.equal(p.status, 201);
	party = p.data.party;
	assert.match(party.inviteCode, /^[A-Z0-9]{8}$/);
	// Bob cannot join with Alice's character, but can with his own.
	assert.equal((await bob.req("POST", "/api/parties/join", {body: {code: party.inviteCode, characterId: aliceChar.id}})).status, 404);
	assert.equal((await bob.req("POST", "/api/parties/join", {body: {code: "AAAAAAAA", characterId: bobChar.id}})).status, 404);
	// A new character asks first what the party allows.
	const looked = await bob.req("POST", "/api/parties/look", {body: {code: party.inviteCode.toLowerCase()}});
	assert.deepEqual(looked.data, {party: {name: "Table", dm: "alice", ruleset: "2024", sourcePolicy: party.sourcePolicy, variants: null}});
	assert.equal((await bob.req("POST", "/api/parties/look", {body: {code: "AAAAAAAA"}})).status, 404);
	assert.equal((await bob.req("POST", "/api/parties/look", {body: {code: "no"}})).status, 400);
	const joined = await bob.req("POST", "/api/parties/join", {body: {code: party.inviteCode, characterId: bobChar.id}});
	assert.equal(joined.status, 200);
	assert.equal(joined.data.party.inviteCode, undefined, "players do not see the invite code");
	caraChar = (await cara.req("POST", "/api/characters", {body: {data: {...newCharacter({name: "Cara's Hero"})}}})).data.character;
	assert.equal((await cara.req("POST", "/api/parties/join", {body: {code: party.inviteCode, characterId: caraChar.id}})).status, 200);
	// DM-only actions
	assert.equal((await bob.req("PUT", `/api/parties/${party.id}`, {body: {name: "Mine now"}})).status, 403);
	assert.equal((await bob.req("PUT", `/api/parties/${party.id}/initiative`, {body: {initiative: {combatants: []}}})).status, 403);
	// Outsiders see nothing
	const carol = new Client();
	const reg = await carol.req("POST", "/api/register", {body: {username: "carol", password: "carol has a passphrase"}});
	assert.equal(reg.status, 403, "registration closed by default");
	assert.equal((await new Client().req("GET", `/api/parties/${party.id}`)).status, 401);
	assert.equal((await admin.req("GET", `/api/parties/${party.id}`)).status, 404, "nor does another account");
});

test("party: the DM sets the variants of the rules", async () => {
	const variantsOf = async variants => (await alice.req("PUT", `/api/parties/${party.id}`, {body: {variants}})).data.party?.variants;
	assert.deepEqual(await variantsOf({skills: "tlotrr"}), {skills: "tlotrr"});
	assert.equal((await bob.req("GET", `/api/parties/${party.id}`)).data.party.variants.skills, "tlotrr");
	for (const bad of ["tlotrr", 5, [], {skills: "constructor"}, {other: "x"}]) assert.equal((await alice.req("PUT", `/api/parties/${party.id}`, {body: {variants: bad}})).status, 400);
	assert.deepEqual(await variantsOf(undefined), {skills: "tlotrr"}, "a change of another field keeps it");
	assert.equal(await variantsOf({skills: ""}), null);
	await variantsOf({skills: "tlotrr"});
	assert.equal(await variantsOf(null), null);
});

test("party: the DM sees the character of a member and changes its play state, but not its build", async () => {
	assert.equal((await alice.req("GET", `/api/characters/${bobChar.id}`)).status, 200);
	assert.equal((await alice.req("PATCH", `/api/characters/${bobChar.id}/state`, {body: {state: {hp: {current: 3, temp: 0}}}})).status, 200);
	const points = async spellPoints => (await alice.req("PATCH", `/api/characters/${bobChar.id}/state`, {body: {state: {hp: {current: 3, temp: 0}, spellPoints}}}));
	assert.deepEqual((await points({used: 5, high: [6], other: 1})).data.state.spellPoints, {used: 5, high: [6]});
	assert.deepEqual((await bob.req("GET", `/api/parties/${party.id}`)).data.party.members[0].state.spellPoints, {used: 5, high: [6]}, "the group sees them");
	for (const bad of [{used: -1}, {used: "5"}, {used: 1, high: [10]}]) assert.equal((await points(bad)).status, 400);
	assert.equal("spellPoints" in (await points(undefined)).data.state, false);
	assert.equal((await alice.req("PUT", `/api/characters/${bobChar.id}`, {body: {data: newCharacter({name: "x"}), version: 2}})).status, 403);
	assert.equal((await bob.req("GET", `/api/characters/${bobChar.id}/portrait`)).status, 404, "no picture yet");
	const own = (await bob.req("GET", `/api/characters/${bobChar.id}`)).data.character;
	assert.equal((await bob.req("PUT", `/api/characters/${bobChar.id}`, {body: {data: {...own.data, portrait: "data:image/png;base64,iVBORw0KGgo="}, version: own.version}})).status, 200);
	assert.equal((await bob.req("GET", `/api/characters/${bobChar.id}/portrait`)).status, 200);
	assert.equal((await alice.req("GET", `/api/characters/${bobChar.id}/portrait`)).status, 200, "the DM sees it too");
	// The party that a character names is not enough: the party must have the character too.
	const doc = (await alice.req("GET", `/api/characters/${bobChar.id}`)).data.character.data;
	const own2 = (await bob.req("POST", "/api/characters", {body: {data: {...doc, name: "Elsewhere"}}})).data.character;
	app.store.characters.get(own2.id).partyId = party.id;
	assert.equal((await alice.req("GET", `/api/characters/${own2.id}`)).status, 404);
	assert.equal((await cara.req("GET", `/api/characters/${own2.id}`)).status, 404);
	app.store.characters.get(own2.id).partyId = null;
	assert.equal((await bob.req("DELETE", `/api/characters/${own2.id}`)).status, 200);
});

test("the shop is only for the characters of a DM", async () => {
	const shop = async (client, id) => (await client.req("GET", `/api/characters/${id}`)).data.character.shop;
	assert.deepEqual([await shop(alice, aliceChar.id), await shop(bob, bobChar.id), await shop(alice, bobChar.id)], [true, false, false]);
});

test("party: hidden combatants stay hidden, and a player sends only the initiative of the own character", async () => {
	const init = {round: 1, turn: 0, combatants: [
		{kind: "npc", name: "Ambusher", init: 15, hp: 30, hpMax: 30, ac: 15, hidden: true},
		{kind: "npc", name: "Goblin", init: 12, hp: 4, hpMax: 10, ac: 13, monsterKey: "test goblin|tst"},
		{kind: "pc", name: "Bob's Hero", characterId: bobChar.id, init: 10},
		{kind: "pc", name: "Intruder", characterId: aliceChar.id, init: 30},
	]};
	const put = await alice.req("PUT", `/api/parties/${party.id}/initiative`, {body: {initiative: init}});
	assert.equal(put.status, 200);
	assert.equal(put.data.initiative.combatants.length, 3, "PCs that are not party members are dropped");
	assert.deepEqual(put.data.initiative.combatants.map(c => c.monsterKey), [null, "test goblin|tst", undefined], "the DM keeps the key for the stat block");
	const seen = await bob.req("GET", `/api/parties/${party.id}/initiative`);
	assert.doesNotMatch(JSON.stringify(seen.data), /monsterKey|test goblin/);
	assert.deepEqual(seen.data.initiative.combatants.map(c => c.name), ["Goblin", "Bob's Hero"]);
	const gob = seen.data.initiative.combatants[0];
	assert.equal(gob.hp, undefined);
	assert.equal(gob.ac, undefined);
	assert.equal(gob.status, "bloodied");
	assert.equal(seen.data.initiative.currentId, null, "current hidden combatant is not revealed");
	// A list from the table: a player without a character, open values, and a monster without hit points.
	const put2 = async initiative => alice.req("PUT", `/api/parties/${party.id}/initiative`, {body: {initiative, version: (await alice.req("GET", `/api/parties/${party.id}/initiative`)).data.initiative.version}});
	const limits = (await put2({round: 5, turn: 0, combatants: [{kind: "npc", name: "x".repeat(80), init: 1, initBonus: 4}, {kind: "npc", name: "High", init: 1, initBonus: 99}, {kind: "npc", name: "Low", init: 1, initBonus: -99}]})).data.initiative;
	assert.deepEqual([limits.round, limits.combatants.map(c => c.initBonus)], [5, [4, 30, -20]]);
	assert.equal((await put2({round: 1, turn: 0, combatants: [{kind: "npc", name: "x".repeat(81), init: 1}]})).status, 400, "a name of 81 characters");
	put.data.initiative.version = limits.version;
	const table = {round: 1, turn: 0, started: false, combatants: [
		{kind: "pc", name: "Anna", init: null}, {kind: "npc", name: "Shadow", init: "", hp: null, hpMax: null, ac: null, group: "group-0001"},
	]};
	const saved = (await alice.req("PUT", `/api/parties/${party.id}/initiative`, {body: {initiative: table, version: put.data.initiative.version}})).data;
	assert.equal(saved.stale, undefined);
	assert.deepEqual(saved.initiative.combatants.map(c => [c.name, c.init, c.hp, c.ac, c.group, c.characterId]), [["Anna", null, undefined, undefined, undefined, undefined], ["Shadow", null, null, null, "group-0001", undefined]]);
	// A player sends the total from the table. A list that the game master started before does not remove it.
	assert.equal((await bob.req("POST", `/api/parties/${party.id}/initiative/submit`, {body: {characterId: bobChar.id, value: ""}})).status, 400);
	assert.equal((await bob.req("POST", `/api/parties/${party.id}/initiative/submit`, {body: {characterId: bobChar.id, value: 17}})).status, 200);
	assert.equal((await bob.req("POST", `/api/parties/${party.id}/initiative/submit`, {body: {characterId: caraChar.id, value: 1}})).status, 403, "the character of another member");
	const late = (await alice.req("PUT", `/api/parties/${party.id}/initiative`, {body: {initiative: table, version: saved.initiative.version}})).data;
	assert.equal(late.stale, true);
	assert.equal(late.initiative.combatants.find(c => c.characterId === bobChar.id).init, 17);
	const before = (await bob.req("GET", `/api/parties/${party.id}/initiative`)).data.initiative;
	assert.deepEqual([before.started, before.currentId], [false, null]);
	assert.equal(before.combatants.find(c => c.name === "Shadow").status, null);
});

test("party: the players see the conditions of a visible monster, and a character has those of its sheet", async () => {
	const url = `/api/parties/${party.id}/initiative`;
	const {version} = (await alice.req("GET", url)).data.initiative;
	const long = `${"x".repeat(100)}|homebrew`;
	const put = await alice.req("PUT", url, {body: {version, initiative: {combatants: [
		{kind: "npc", name: "Goblin", conditions: ["prone|xphb", "prone|xphb", long]}, {kind: "npc", name: "Ambusher", hidden: true, conditions: ["invisible|xphb"]},
		{kind: "pc", name: "Anna", conditions: ["poisoned|xphb"]}, {kind: "pc", name: "Bob's Hero", characterId: bobChar.id, conditions: ["stunned|xphb"]},
	]}}});
	assert.deepEqual(put.data.initiative.combatants.map(c => c.conditions), [["prone|xphb", long], ["invisible|xphb"], ["poisoned|xphb"], []]);
	const seen = (await bob.req("GET", url)).data;
	assert.deepEqual(seen.initiative.combatants.map(c => [c.name, c.conditions]), [["Goblin", ["prone|xphb", long]], ["Anna", ["poisoned|xphb"]], ["Bob's Hero", []]]);
	assert.doesNotMatch(JSON.stringify(seen), /invisible|Ambusher/);
});

test("party: the monsters that arrive later are only for the DM, and a player who sends a value keeps them", async () => {
	const url = `/api/parties/${party.id}/initiative`;
	const save = async initiative => (await alice.req("PUT", url, {body: {initiative, version: (await alice.req("GET", url)).data.initiative.version}}));
	const goblin = {id: "goblin00001", kind: "npc", name: "Goblin", hp: 7, hpMax: 7};
	const {initiative} = (await save({round: 2, started: true, combatants: [goblin], waiting: [
		{id: "reserve0001", name: "Reserve", kind: "npc", arrives: 3, told: true, hp: 5, hpMax: 9, monsterKey: "test goblin|tst"}, {name: "Late", arrives: 9999},
		goblin, {kind: "pc", name: "Not a monster", arrives: 2}, null, "x",
	]})).data;
	assert.deepEqual(initiative.waiting.map(c => [c.name, c.arrives, c.told, c.hp]), [["Reserve", 3, true, 5], ["Late", 999, undefined, null]]);
	assert.equal((await save({combatants: [], waiting: [{arrives: 2}]})).status, 400, "a name is necessary");
	assert.equal((await bob.req("POST", `${url}/submit`, {body: {characterId: bobChar.id, value: 11}})).status, 200);
	assert.equal((await alice.req("GET", url)).data.initiative.waiting.length, 2);
	assert.doesNotMatch(JSON.stringify((await bob.req("GET", url)).data), /Reserve|Late|waiting|arrives/);
	const old = (await save({combatants: [goblin]})).data.initiative;
	assert.deepEqual(old.waiting, [], "a list of an older version has no such field");
});

test("party: the monsters that the DM removed are only for the DM, and only during a fight", async () => {
	const url = `/api/parties/${party.id}/initiative`;
	const save = async initiative => (await alice.req("PUT", url, {body: {initiative, version: (await alice.req("GET", url)).data.initiative.version}}));
	const goblin = {id: "goblin00001", kind: "npc", name: "Goblin"};
	const removed = [{id: "scout000001", name: "Scout", hidden: true, defeated: false, hp: 3}, goblin, {name: "No id"}, null];
	const {initiative} = (await save({started: true, combatants: [goblin], removed})).data;
	assert.deepEqual(initiative.removed, [{id: "scout000001", name: "Scout", hidden: true, defeated: false}]);
	assert.doesNotMatch(JSON.stringify((await bob.req("GET", url)).data), /Scout|removed/);
	assert.equal((await save({started: true, combatants: [], removed: [{id: "scout000001", name: "x".repeat(81)}]})).status, 400);
	assert.deepEqual((await save({started: false, combatants: [goblin], removed})).data.initiative.removed, []);
	// The names of these monsters, for the numbers of the next ones.
	assert.deepEqual((await save({started: true, combatants: [goblin], usedNames: ["Scout", "Scout 2", "Scout"]})).data.initiative.usedNames, ["Scout", "Scout 2"]);
	assert.doesNotMatch(JSON.stringify((await bob.req("GET", url)).data), /Scout|usedNames/);
	for (const bad of [[5], [""], ["x".repeat(81)]]) assert.equal((await save({started: true, combatants: [], usedNames: bad})).status, 400);
	assert.deepEqual((await save({started: true, combatants: [goblin], usedNames: "Scout"})).data.initiative.usedNames, []);
});

test("party: only the DM calls the group to a rest or a new level", async () => {
	// The members see the last call.
	assert.equal((await bob.req("POST", `/api/parties/${party.id}/signal`, {body: {kind: "long"}})).status, 403);
	assert.equal((await new Client().req("POST", `/api/parties/${party.id}/signal`, {body: {kind: "long"}})).status, 401);
	assert.equal((await alice.req("POST", `/api/parties/${party.id}/signal`, {body: {kind: "nap"}})).status, 400);
	const versionBefore = (await bob.req("GET", `/api/characters/${bobChar.id}`)).data.character.version;
	const signal = await alice.req("POST", `/api/parties/${party.id}/signal`, {body: {kind: "long"}});
	assert.equal(signal.status, 201);
	const seenSignal = (await bob.req("GET", `/api/parties/${party.id}`)).data.party.signal;
	assert.deepEqual([seenSignal.kind, seenSignal.id], ["long", signal.data.signal.id]);
	assert.equal((await bob.req("GET", `/api/characters/${bobChar.id}`)).data.character.version, versionBefore, "the character stays as it is");
});

test("party: secret rolls stay with the DM, and nobody rolls as the character of another member", async () => {
	const secret = await alice.req("POST", `/api/parties/${party.id}/rolls`, {body: {expression: "1d20", label: "Stealth check", secret: true}});
	assert.equal(secret.status, 201);
	const pub = await bob.req("POST", `/api/parties/${party.id}/rolls`, {body: {expression: "2d6+3", label: "Damage", characterId: bobChar.id}});
	assert.equal(pub.status, 201);
	const bobLog = await bob.req("GET", `/api/parties/${party.id}/log`);
	assert.ok(bobLog.data.log.every(e => !e.secret));
	assert.equal(bobLog.data.log.length, 1);
	assert.equal((await alice.req("GET", `/api/parties/${party.id}/log`)).data.log.length, 2);
	assert.equal((await bob.req("POST", `/api/parties/${party.id}/rolls`, {body: {expression: "1d20", characterId: caraChar.id}})).status, 403, "the character of another member");
	assert.equal((await bob.req("POST", `/api/parties/${party.id}/rolls`, {body: {expression: "1d20", characterId: aliceChar.id}})).status, 403, "a character outside the party");
	assert.equal((await bob.req("POST", `/api/parties/${party.id}/rolls`, {body: {expression: "999d999999"}})).status, 400);
});

test("party: the DM shows a secret roll later, and it stands in the log with its real time", async () => {
	const at = `/api/parties/${party.id}`;
	const streams = [];
	const listen = async client => {
		const stop = new AbortController();
		const res = await fetch(`${base}${at}/events`, {headers: {Cookie: client.cookie}, signal: stop.signal});
		const seen = {text: "", stop};
		(async () => {
			for await (const part of res.body) seen.text += Buffer.from(part).toString();
		})().catch(() => {});
		streams.push(seen);
		return seen;
	};
	try {
		const [player, dm] = [await listen(bob), await listen(alice)];
		const {roll} = (await alice.req("POST", `${at}/rolls`, {body: {expression: "1d20+4", label: "Claw of the beast", kind: "attack", secret: true}})).data;
		const open = (await bob.req("POST", `${at}/rolls`, {body: {expression: "1d6", label: "After the claw"}})).data.roll;
		const until = async (seen, text) => {
			for (let i = 0; i < 100 && !seen.text.includes(text); i++) await new Promise(resolve => setTimeout(resolve, 20));
			assert.ok(seen.text.includes(text), text);
		};
		await until(player, open.id);
		await until(dm, roll.id);
		assert.doesNotMatch(player.text, /Claw of the beast/);
		assert.ok(!player.text.includes(roll.id));
		for (const part of ["", "/log", "/initiative", "/treasury", "/notes"]) assert.doesNotMatch(JSON.stringify((await bob.req("GET", `${at}${part}`)).data), /Claw of the beast/, part);

		const show = `${at}/rolls/${roll.id}/show`;
		assert.equal((await bob.req("POST", show)).status, 403, "a player cannot show it");
		assert.equal((await new Client().req("POST", show)).status, 401);
		assert.equal((await alice.req("POST", `${at}/rolls/nothing00001/show`)).status, 404);
		assert.doesNotMatch(JSON.stringify((await bob.req("GET", `${at}/log`)).data), /Claw of the beast/);
		const shown = await alice.req("POST", show);
		assert.equal(shown.status, 200);
		assert.deepEqual(shown.data.roll, {...roll, secret: false});
		await until(player, roll.id);
		const {log} = (await bob.req("GET", `${at}/log`)).data;
		assert.deepEqual(log.slice(-2).map(e => [e.id, e.at]), [[roll.id, roll.at], [open.id, open.at]], "before the later roll");
		assert.equal((await alice.req("POST", show)).status, 200, "a second click changes nothing");
	} finally {
		for (const s of streams) s.stop.abort();
	}
});

test("party: a roll on a table has the text of the line with the result", async () => {
	const at = `/api/parties/${party.id}`;
	const send = async (client, more) => (await client.req("POST", `${at}/rolls`, {body: {expression: "1d4", label: "Test Finds", ...more}})).data.roll;
	const lines = [{min: 1, max: 2, text: "A lamp"}, {min: 3, max: 4, text: `A map\u202e ${"of a long way ".repeat(40)}`}];
	for (let i = 0; i < 12; i++) {
		const {text, result} = await send(bob, {lines});
		if (result.total < 3) assert.equal(text, "A lamp");
		else assert.ok(text.startsWith("A map of a long way") && text.length <= 300 && text.endsWith("…"), text);
	}
	assert.match((await bob.req("GET", `${at}/log`)).data.log.at(-1).text, /^A (lamp|map)/);
	for (const broken of [undefined, "x", 5, {}, [null, 3], [{min: 1, max: 4}], [{min: 1, max: 4, text: {a: 1}}], [{min: 7, max: 9, text: "no"}]]) assert.equal((await send(bob, {lines: broken})).text, null, JSON.stringify(broken));
	// The largest table goes through, and the text of a secret roll stays with the DM.
	const large = Array.from({length: 200}, (_, i) => ({min: i + 1, max: i + 1, text: "ä".repeat(300)}));
	assert.equal((await send(alice, {expression: "1d200", lines: large})).text.length, 300);
	const secret = await send(alice, {secret: true, lines: [{min: 1, max: 4, text: "The hidden door"}]});
	assert.equal(secret.text, "The hidden door");
	assert.doesNotMatch(JSON.stringify((await bob.req("GET", `${at}/log`)).data), /hidden door/);
});

test("homebrew uploads are validated and cannot shadow official sources", async () => {
	const plain = {_meta: {sources: [{json: "PlainBrew"}]}, feat: [{name: "Plain", source: "PlainBrew", entries: ["x"]}]};
	assert.equal((await bob.req("POST", "/api/homebrew", {body: {json: JSON.stringify(plain)}})).status, 403, "only admins upload by default");
	assert.equal((await bob.req("PUT", "/api/admin/settings", {body: {homebrewUploads: "users"}})).status, 403);
	assert.equal((await admin.req("PUT", "/api/admin/settings", {body: {homebrewUploads: "users"}})).status, 200);
	const phb = {_meta: {sources: [{json: "PHB", full: "Fake"}]}, spell: [{name: "Bolt", source: "PHB", level: 9}]};
	assert.equal((await bob.req("POST", "/api/homebrew", {body: {json: JSON.stringify(phb)}})).status, 400, "known official source");
	const shadow = {_meta: {sources: [{json: "TST", full: "Fake"}]}, spell: [{name: "Bolt", source: "TST", level: 9}]};
	assert.equal((await bob.req("POST", "/api/homebrew", {body: {json: JSON.stringify(shadow)}})).status, 400);
	const noMatch = {_meta: {sources: [{json: "MyBrew"}]}, spell: [{name: "Spoof", source: "TST", level: 1}]};
	assert.equal((await bob.req("POST", "/api/homebrew", {body: {json: JSON.stringify(noMatch)}})).status, 400);
	const evil = '{"_meta":{"sources":[{"json":"MyBrew","full":"My Brew"}]},"feat":[{"name":"Brew Feat","source":"MyBrew","__proto__":{"polluted":1},"entries":["x"]}],"unknownProp":[1]}';
	const ok = await bob.req("POST", "/api/homebrew", {body: {json: evil, name: "My Brew"}});
	assert.equal(ok.status, 201);
	assert.equal(ok.data.homebrew.count, 1);
	assert.equal(({}).polluted, undefined);
	const list = await alice.req("GET", "/api/homebrew");
	assert.equal(list.data.homebrew.length, 1);
	assert.equal((await alice.req("DELETE", `/api/homebrew/${ok.data.homebrew.id}`)).status, 403, "only uploader or admin may delete");
	assert.equal((await bob.req("DELETE", `/api/homebrew/${ok.data.homebrew.id}`)).status, 200);
});

test("homebrew can be switched off and on again without deleting it", async () => {
	assert.equal((await admin.req("PUT", "/api/admin/settings", {body: {homebrewUploads: "users"}})).status, 200);
	const brew = {_meta: {sources: [{json: "SwitchBrew", full: "Switch Brew"}]}, feat: [{name: "Switch Feat", source: "SwitchBrew", entries: ["x"]}]};
	const up = await bob.req("POST", "/api/homebrew", {body: {json: JSON.stringify(brew), name: "Switch Brew"}});
	assert.equal(up.status, 201);
	const id = up.data.homebrew.id;
	const inData = () => (app.data.compendium?.sources || []).some(s => String(s.id).toLowerCase() === "switchbrew");
	const row = async () => (await alice.req("GET", "/api/homebrew")).data.homebrew.find(b => b.id === id);
	await app.data.rebuild();
	assert.ok(inData(), "a new file takes part in the data");
	assert.equal((await row()).disabled, false);

	assert.equal((await alice.req("PUT", `/api/homebrew/${id}`, {body: {enabled: false}})).status, 403, "only the uploader or an admin may switch it");
	for (const bad of [{}, {enabled: "no"}, {enabled: null}]) assert.equal((await bob.req("PUT", `/api/homebrew/${id}`, {body: bad})).status, 400, JSON.stringify(bad));
	assert.equal((await bob.req("PUT", `/api/homebrew/${id}`, {body: {enabled: false}})).status, 200);
	await app.data.rebuild();
	assert.ok(!inData(), "a switched off file is not in the data");
	const off = await row();
	assert.equal(off.disabled, true);
	assert.equal(off.count, 1, "the file and its count stay");
	const clash = await bob.req("POST", "/api/homebrew", {body: {json: JSON.stringify(brew)}});
	assert.equal(clash.status, 400, "the source id stays reserved while the file is off");

	assert.equal((await admin.req("PUT", `/api/homebrew/${id}`, {body: {enabled: true}})).status, 200);
	await app.data.rebuild();
	assert.ok(inData(), "switched on again");
	assert.equal((await row()).disabled, false);
	assert.equal((await alice.req("PUT", "/api/homebrew/nope", {body: {enabled: true}})).status, 404);
	assert.equal((await bob.req("DELETE", `/api/homebrew/${id}`)).status, 200);
});

test("hostile homebrew cannot pollute prototypes or block the server", async () => {
	const evil = {_meta: {sources: [{json: "EvilBrew", full: "Evil"}]}, spell: [
		{name: "Parent", source: "EvilBrew", level: 1, entries: ["a".repeat(60)]},
		{name: "Child", source: "EvilBrew", _copy: {name: "Parent", source: "EvilBrew", _mod: {
			_: {mode: "setProp", prop: "__proto__.disabled", value: true},
			"x.__proto__": {mode: "setProp", prop: "y", value: 1},
			entries: {mode: "replaceTxt", replace: "(a|a|a)+z", with: "", tagInsensitive: true},
		}}},
	]};
	const up = await bob.req("POST", "/api/homebrew", {body: {json: JSON.stringify(evil)}});
	assert.equal(up.status, 201);
	const t0 = Date.now();
	assert.equal((await alice.req("GET", "/api/health")).status, 200);
	assert.ok(Date.now() - t0 < 2000, "server answers while the build runs");
	await app.data.rebuild();
	assert.equal(({}).disabled, undefined, "Object.prototype untouched");
	assert.equal((await admin.req("GET", "/api/session")).data.user.username, "gamemaster", "admins can still sign in");
	assert.equal(app.data.status.state, "ready");
	assert.equal((await bob.req("DELETE", `/api/homebrew/${up.data.homebrew.id}`)).status, 200);
});

test("homebrew that breaks the build budget is quarantined and the data stays available", async () => {
	const saved = {mem: app.data.cfg.buildMemoryMb, proc: app.data.cfg.buildProcessTimeoutMs};
	app.data.cfg.buildMemoryMb = 256;
	app.data.cfg.buildProcessTimeoutMs = 15_000;
	try {
		// A _copy chain whose copies grow with every step: memory use explodes during the build.
		const spells = [{name: "Bomb 0", source: "BombBrew", level: 1, entries: ["x".repeat(2000)]}];
		for (let i = 1; i < 3000; i++) spells.push({name: `Bomb ${i}`, source: "BombBrew", _copy: {name: `Bomb ${i - 1}`, source: "BombBrew", _mod: {entries: {mode: "appendArr", items: "y".repeat(2000)}}}});
		const up = await bob.req("POST", "/api/homebrew", {body: {json: JSON.stringify({_meta: {sources: [{json: "BombBrew"}]}, spell: spells})}});
		assert.equal(up.status, 201);
		await app.data.rebuild();
		const list = await alice.req("GET", "/api/homebrew");
		const bomb = list.data.homebrew.find(b => b.id === up.data.homebrew.id);
		assert.ok(bomb.quarantined, "bomb quarantined");
		assert.equal(app.data.status.state, "ready");
		assert.equal((await alice.req("GET", "/api/data/compendium")).status, 200, "data still served");
		assert.equal((await bob.req("POST", `/api/homebrew/${bomb.id}/release`)).status, 403, "only admins release");
		assert.equal((await bob.req("DELETE", `/api/homebrew/${bomb.id}`)).status, 200);

		// A harmless file uploaded together with a bomb is not quarantined with it.
		const innocent = {_meta: {sources: [{json: "NiceBrew"}]}, feat: [{name: "Nice Feat", source: "NiceBrew", entries: ["fine"]}]};
		const bomb2 = {_meta: {sources: [{json: "BombBrew2"}]}, spell: spells.map(x => JSON.parse(JSON.stringify(x).replaceAll("BombBrew", "BombBrew2")))};
		const [u1, u2] = await Promise.all([
			bob.req("POST", "/api/homebrew", {body: {json: JSON.stringify(innocent)}}),
			bob.req("POST", "/api/homebrew", {body: {json: JSON.stringify(bomb2)}}),
		]);
		assert.equal(u1.status, 201);
		assert.equal(u2.status, 201);
		await app.data.rebuild();
		const after = (await alice.req("GET", "/api/homebrew")).data.homebrew;
		assert.equal(after.find(b => b.id === u1.data.homebrew.id).quarantined, null, "innocent file stays active");
		assert.ok(after.find(b => b.id === u2.data.homebrew.id).quarantined, "bomb quarantined");
		for (const b of after) await bob.req("DELETE", `/api/homebrew/${b.id}`);
	} finally {
		app.data.cfg.buildMemoryMb = saved.mem;
		app.data.cfg.buildProcessTimeoutMs = saved.proc;
	}
});

test("deeply nested request bodies are rejected without parsing", async () => {
	const deep = "[".repeat(5000) + "]".repeat(5000);
	const r = await alice.req("POST", "/api/characters", {body: `{"a":${deep}}`});
	assert.equal(r.status, 400);
});

test("behind a proxy: only the last forwarded address counts, and failed logins do not lock out the owner", async () => {
	const storageDir = await tempDir("ledger-srv-proxy-");
	const cfg2 = {...loadConfig({}), storageDir, cacheDir: path.join(storageDir, "cache"), staticDir: path.join(storageDir, "none"), port: 0, host: "127.0.0.1", logRequests: false, trustProxy: true};
	const saved = process.env.FIVETOOLS_DIR;
	delete process.env.FIVETOOLS_DIR;
	const app2 = await createServer(cfg2, {log: () => {}});
	process.env.FIVETOOLS_DIR = saved;
	const addr = await app2.start();
	const b2 = `http://127.0.0.1:${addr.port}`;
	const post = (url, body, xff) => fetch(b2 + url, {method: "POST", headers: {"Content-Type": "application/json", "X-Requested-With": "ledger", "X-Forwarded-For": xff}, body: JSON.stringify(body)});
	try {
		const token = (await fs.readFile(path.join(storageDir, "setup-token.txt"), "utf8")).trim();
		assert.equal((await post("/api/setup", {username: "warden", password: "warden passphrase"}, "127.0.0.1")).status, 403, "forwarded loopback does not skip the setup token");
		assert.equal((await post("/api/setup", {token, username: "warden", password: "warden passphrase"}, "10.0.0.5")).status, 201);
		for (let i = 0; i < 8; i++) assert.equal((await post("/api/login", {username: "warden", password: "wrong guess"}, `1.2.3.${i}, 10.0.0.66`)).status, 401);
		assert.equal((await post("/api/login", {username: "warden", password: "wrong guess"}, "9.9.9.9, 10.0.0.66")).status, 429, "forged first entries do not reset the limit");
		assert.equal((await post("/api/login", {username: "warden", password: "warden passphrase"}, "10.0.0.5")).status, 200, "owner from another address can sign in");
	} finally {
		await app2.stop();
	}
});

test("path traversal and bad image paths are rejected", async () => {
	for (const p of ["/api/img/..%2F..%2Fetc%2Fpasswd.png", "/api/img/%2Fetc%2Fpasswd.png", "/api/img/https:%2F%2Fevil.example%2Fx.png", "/api/img/a/b.svg"]) {
		const r = await alice.req("GET", p);
		assert.ok([400, 404].includes(r.status), `${p} -> ${r.status}`);
	}
	const unauth = await new Client().req("GET", "/api/img/races/x.webp");
	assert.equal(unauth.status, 401);
	const res = await fetch(`${base}/..%2F..%2Fpackage.json`);
	assert.ok([403, 404].includes(res.status));
});

test("monster search requires auth and returns indexed data", async () => {
	assert.equal((await new Client().req("GET", "/api/data/monsters?q=gob")).status, 401);
	const r = await alice.req("GET", "/api/data/monsters?q=test");
	const dragon = r.data.results.find(m => m.name === "Test Dragon");
	assert.equal(dragon.init, 12, "2024 initiative: DEX mod + 2x PB(CR17)");
});

test("admins can hide sources and single entries for the whole server", async () => {
	const names = async () => {
		const c = await alice.req("GET", "/api/data/compendium");
		return {spells: c.data.spell.map(x => x.name), races: c.data.race.map(x => `${x.name}|${x.source}`), sources: c.data.sources};
	};
	const before = await names();
	assert.ok(before.spells.includes("Bolt"));
	assert.equal((await bob.req("PUT", "/api/admin/content", {body: {mode: "blacklist", sources: [], entities: []}})).status, 403);
	assert.equal((await admin.req("PUT", "/api/admin/content", {body: {mode: "blacklist", sources: ["TS1"], entities: [{kind: "spell", name: "Bolt", source: "TST"}]}})).status, 202);
	await app.data.rebuild();
	const after = await names();
	assert.ok(!after.spells.includes("Bolt"), "single entry hidden");
	assert.ok(!after.races.some(r => r.endsWith("|TS1")), "blocked source hidden");
	assert.ok(after.sources.find(x => x.id === "TS1")?.blocked, "source marked as blocked");
	const view = await admin.req("GET", "/api/admin/content");
	assert.equal(view.data.policy.entities.length, 1);
	assert.equal((await admin.req("PUT", "/api/admin/content", {body: {mode: "sideways", sources: [], entities: []}})).status, 400);
	assert.equal((await admin.req("PUT", "/api/admin/content", {body: {mode: "blacklist", sources: [], entities: [{kind: "planet", name: "x", source: "y"}]}})).status, 400);
	assert.equal((await admin.req("PUT", "/api/admin/content", {body: {mode: "blacklist", sources: [], entities: []}})).status, 202);
	await app.data.rebuild();
	assert.ok((await names()).spells.includes("Bolt"));
});

test("pictures follow the content policy and the served data", async () => {
	const img = await alice.req("GET", "/api/img/races/TST/Testling.png", {raw: true});
	assert.equal(img.status, 200);
	assert.equal(img.headers.get("content-type"), "image/png");
	await img.arrayBuffer();
	assert.equal((await alice.req("GET", "/api/img/races/TST/Unused.png")).status, 404, "a file that no entry uses is not served");
	assert.equal((await admin.req("PUT", "/api/admin/content", {body: {mode: "blacklist", sources: ["TS1"], entities: [{kind: "race", name: "Testling", source: "TST"}]}})).status, 202);
	await app.data.rebuild();
	assert.equal((await alice.req("GET", "/api/img/races/TST/Testling.png")).status, 404, "blocked entry: picture hidden");
	assert.equal((await alice.req("GET", "/api/img/races/TS1/Oldling.png")).status, 404, "blocked source: picture hidden");
	const c = await alice.req("GET", "/api/data/compendium");
	assert.deepEqual(Object.keys(c.data.images).filter(k => k.startsWith("race|") && !k.startsWith("race|forkling")), [], "no picture entries for blocked content");
	assert.equal((await admin.req("PUT", "/api/admin/content", {body: {mode: "blacklist", sources: [], entities: []}})).status, 202);
	await app.data.rebuild();
	assert.equal((await alice.req("GET", "/api/img/races/TST/Testling.png", {raw: true})).status, 200);
});

test("content policy input: source ids and names without control characters", async () => {
	const put = body => admin.req("PUT", "/api/admin/content", {body: {mode: "blacklist", sources: [], entities: [], ...body}});
	assert.equal((await put({sources: ["T\u0435st\u202e"]})).status, 400, "bidi override and Cyrillic letters");
	assert.equal((await put({sources: ["x".repeat(81)]})).status, 400);
	assert.equal((await put({entities: [{kind: "spell", name: "Bolt\u202e", source: "TST"}]})).status, 400);
	assert.equal((await put({sources: ["HomebrewSource-2 (v1.5)", "Mock+", "Mock&Brew!"], entities: [{kind: "spell", name: "Bigby's Hånd", source: "TST"}]})).status, 202);
	assert.equal((await put({})).status, 202);
	await app.data.rebuild();
});

/** A second server without data, for tests that need their own rate limits and users. */
async function isolatedServer () {
	const storageDir = await tempDir("ledger-srv-iso-");
	const cfg = {...loadConfig({}), storageDir, cacheDir: path.join(storageDir, "cache"), staticDir: path.join(storageDir, "none"), port: 0, host: "127.0.0.1", logRequests: false};
	const saved = process.env.FIVETOOLS_DIR;
	delete process.env.FIVETOOLS_DIR;
	const server = await createServer(cfg, {log: () => {}});
	process.env.FIVETOOLS_DIR = saved;
	const addr = await server.start();
	const url = `http://127.0.0.1:${addr.port}`;
	const call = async (method, p, {body, cookie} = {}) => {
		const res = await fetch(url + p, {method, headers: {"X-Requested-With": "ledger", ...(body ? {"Content-Type": "application/json"} : {}), ...(cookie ? {Cookie: cookie} : {})}, body: body ? JSON.stringify(body) : undefined});
		const setCookies = res.headers.getSetCookie();
		let data = null;
		try {
			data = await res.json();
		} catch { /* not json */ }
		return {status: res.status, data, setCookies, session: setCookies.find(c => c.startsWith("ledger_sid="))?.split(";")[0], device: setCookies.find(c => c.startsWith("ledger_dev=")) || null};
	};
	return {server, url, call};
}

test("routes that write have a limit per minute", async () => {
	const {server, call: send} = await isolatedServer();
	try {
		const {session: cookie} = await send("POST", "/api/setup", {body: {username: "keeper", password: "keeper passphrase"}});
		const call = (method, p, body) => send(method, p, {cookie, ...(body ? {body} : {})});
		const {data: {party}} = await call("POST", "/api/parties", {name: "Party", ruleset: "2024"});
		const {data: {character}} = await call("POST", "/api/characters", {data: newCharacter({name: "Hero"})});
		const base = `/api/parties/${party.id}`;
		// The answers before the limit do not matter here.
		for (const [method, p, body, max] of [
			["PUT", base, {name: "Party"}, 120],
			["POST", `${base}/rolls/${"a".repeat(32)}/show`, {}, 60],
			["POST", `${base}/initiative/submit`, {value: "x"}, 240],
			["POST", `/api/characters/${character.id}/clone`, {}, 60],
			["DELETE", "/api/homebrew/none", null, 120],
		]) {
			const states = [];
			while (states.length < max + 20 && states.at(-1) !== 429) states.push((await call(method, p, body)).status);
			assert.equal(states.at(-1), 429, `${method} ${p}: ${states.length} ${states.at(-1)}`);
		}
	} finally {
		await server.stop();
	}
});

test("a browser that signed in before keeps its own sign-in budget", async () => {
	const {server, call} = await isolatedServer();
	try {
		const setup = await call("POST", "/api/setup", {body: {username: "keeper", password: "keeper passphrase"}});
		assert.equal(setup.status, 201);
		assert.ok(setup.device, "device cookie after sign-in");
		assert.match(setup.device, /Path=\/api\/login/);
		assert.match(setup.device, /HttpOnly/);
		const device = setup.device.split(";")[0];
		// Someone on the same network guesses the password: that address is locked.
		for (let i = 0; i < 8; i++) assert.equal((await call("POST", "/api/login", {body: {username: "keeper", password: "wrong guess"}})).status, 401);
		assert.equal((await call("POST", "/api/login", {body: {username: "keeper", password: "keeper passphrase"}})).status, 429);
		// The owner's browser still signs in.
		assert.equal((await call("POST", "/api/login", {body: {username: "keeper", password: "keeper passphrase"}, cookie: device})).status, 200);
		// A forged or foreign device cookie does not help.
		assert.equal((await call("POST", "/api/login", {body: {username: "keeper", password: "keeper passphrase"}, cookie: "ledger_dev=AAAAAAAAAAAAAAAA.forgedforgedforgedforgedforged12"})).status, 429);
		// Failed guesses with the device cookie count against that cookie only.
		for (let i = 0; i < 8; i++) assert.equal((await call("POST", "/api/login", {body: {username: "keeper", password: "wrong guess"}, cookie: device})).status, 401);
		assert.equal((await call("POST", "/api/login", {body: {username: "keeper", password: "keeper passphrase"}, cookie: device})).status, 429);
	} finally {
		await server.stop();
	}
});

/** Opens a party event stream; resolves "ended" when the server closes it, or "open" after ms. */
async function openStream (url, cookie) {
	const res = await fetch(url, {headers: {Cookie: cookie}});
	assert.equal(res.status, 200);
	const reader = res.body.getReader();
	await reader.read(); // "retry:" line
	return {
		closedWithin: ms => Promise.race([
			(async () => {
				for (;;) if ((await reader.read()).done) return "ended";
			})(),
			new Promise(resolve => setTimeout(() => resolve("open"), ms)),
		]),
		cancel: () => reader.cancel().catch(() => {}),
	};
}

test("live party streams end when the session ends", async () => {
	const {server, url, call} = await isolatedServer();
	const streams = [];
	try {
		const admin2 = (await call("POST", "/api/setup", {body: {username: "boss", password: "boss passphrase"}})).session;
		const temp = (await call("POST", "/api/admin/users", {body: {username: "dana"}, cookie: admin2})).data.tempPassword;
		let dana = (await call("POST", "/api/login", {body: {username: "dana", password: temp}})).session;
		assert.equal((await call("POST", "/api/account/password", {body: {current: temp, next: "dana passphrase one"}, cookie: dana})).status, 200);
		const party = (await call("POST", "/api/parties", {body: {name: "Stream Test", ruleset: "2024"}, cookie: dana})).data.party;
		assert.ok(party?.id);
		const events = `${url}/api/parties/${party.id}/events`;

		// Password change in another browser ends the streams of the other sessions.
		const s1 = await openStream(events, dana);
		streams.push(s1);
		const other = (await call("POST", "/api/login", {body: {username: "dana", password: "dana passphrase one"}})).session;
		assert.equal((await call("POST", "/api/account/password", {body: {current: "dana passphrase one", next: "dana passphrase two"}, cookie: other})).status, 200);
		assert.equal(await s1.closedWithin(2000), "ended", "old session: stream closed after the password change");

		// Disabling the account ends its streams.
		const s2 = await openStream(events, other);
		streams.push(s2);
		const users = (await call("GET", "/api/admin/users", {cookie: admin2})).data.users;
		const danaId = users.find(u => u.username === "dana").id;
		assert.equal((await call("PATCH", `/api/admin/users/${danaId}`, {body: {disabled: true}, cookie: admin2})).status, 200);
		assert.equal(await s2.closedWithin(2000), "ended", "disabled user: stream closed");

		// Sign-out ends the stream of that session.
		assert.equal((await call("PATCH", `/api/admin/users/${danaId}`, {body: {disabled: false}, cookie: admin2})).status, 200);
		dana = (await call("POST", "/api/login", {body: {username: "dana", password: "dana passphrase two"}})).session;
		const s3 = await openStream(events, dana);
		streams.push(s3);
		assert.equal(await s3.closedWithin(300), "open", "a valid session keeps its stream");
		assert.equal((await call("POST", "/api/logout", {cookie: dana})).status, 200);
		assert.equal(await s3.closedWithin(2000), "ended", "signed out: stream closed");
	} finally {
		for (const s of streams) await s.cancel();
		await server.stop();
	}
});

test("compendium is served compressed with ETag revalidation", async () => {
	const res = await alice.req("GET", "/api/data/compendium", {raw: true, headers: {"Accept-Encoding": "gzip"}});
	assert.equal(res.status, 200);
	const etag = res.headers.get("etag");
	assert.ok(etag);
	await res.arrayBuffer();
	const again = await alice.req("GET", "/api/data/compendium", {raw: true, headers: {"If-None-Match": etag}});
	assert.equal(again.status, 304);
});

test("logout invalidates the session server-side", async () => {
	const c = new Client();
	await c.req("POST", "/api/login", {body: {username: "alice", password: "alice has a long passphrase"}});
	const stolen = c.cookie;
	assert.equal((await c.req("GET", "/api/characters")).status, 200);
	await c.req("POST", "/api/logout");
	const replay = new Client();
	replay.cookie = stolen;
	assert.equal((await replay.req("GET", "/api/characters")).status, 401);
});

test("a session ends after the idle time and after the longest time", async () => {
	const {server, call} = await isolatedServer();
	try {
		const cookie = (await call("POST", "/api/setup", {body: {username: "sleeper", password: "sleeper passphrase"}})).session;
		const signIn = async () => (await call("POST", "/api/login", {body: {username: "sleeper", password: "sleeper passphrase"}})).session;
		const age = change => Object.values(server.store.sessions.data.sessions).forEach(change);
		const status = async c => (await call("GET", "/api/characters", {cookie: c})).status;
		const {sessionIdleHours, sessionMaxDays} = loadConfig({});
		age(s => { s.lastSeen -= (sessionIdleHours - 1) * 3600e3; });
		assert.equal(await status(cookie), 200, "shortly before the end");
		age(s => { s.lastSeen -= (sessionIdleHours + 1) * 3600e3; });
		assert.equal(await status(cookie), 401, "idle for too long");
		const second = await signIn();
		age(s => { s.createdAt -= (sessionMaxDays + 1) * 86400e3; });
		assert.equal(await status(second), 401, "in use, but too old");
	} finally {
		await server.stop();
	}
});

test("one user has at most 8 live streams", async () => {
	const url = `${base}/api/parties/${party.id}/events`;
	const open = cookie => fetch(url, {headers: {Cookie: cookie}});
	const streams = [];
	try {
		for (let i = 0; i < 8; i++) streams.push(await open(bob.cookie));
		assert.deepEqual(streams.map(r => r.status), Array(8).fill(200));
		streams.push(await open(bob.cookie), await open(cara.cookie));
		assert.deepEqual(streams.slice(8).map(r => r.status), [429, 200], "another user still gets a stream");
	} finally {
		for (const r of streams) await r.body.cancel().catch(() => {});
	}
});
