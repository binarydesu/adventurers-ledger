// Backup and restore: bundle contents, secrets, validation, plan and apply, and all-or-nothing writes.
import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import {tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {loadConfig} from "../../server/config.js";
import {createServer} from "../../server/index.js";
import {addCombatants, newSidekick, MAX_REMOVED} from "../../shared/initiative.js";
import {newCharacter} from "../../shared/character.js";
import {BackupService} from "../../server/backup.js";

const REG_CODE = "registration-code-secret-77";
const DS_PASS = "data-source-secret-pass-42";

let app;
let base;
let fx;
let setupToken;
const SECRETS = [];

class Client {
	constructor (url) {
		this.url = url;
		this.cookie = null;
	}

	async req (method, p, {body, headers = {}} = {}) {
		const h = {"X-Requested-With": "ledger", ...headers};
		const isBin = Buffer.isBuffer(body);
		if (body !== undefined && !h["Content-Type"]) h["Content-Type"] = isBin ? "application/gzip" : "application/json";
		if (this.cookie) h.Cookie = this.cookie;
		const res = await fetch((this.url || base) + p, {method, headers: h, body: body === undefined ? undefined : isBin || typeof body === "string" ? body : JSON.stringify(body), redirect: "manual"});
		const sc = res.headers.get("set-cookie");
		if (sc) this.cookie = sc.split(";")[0];
		const buf = Buffer.from(await res.arrayBuffer());
		let data = null;
		try {
			data = JSON.parse(buf.toString("utf8"));
		} catch { /* binary or empty */ }
		return {status: res.status, data, buf, headers: res.headers};
	}

	get token () {
		return this.cookie.split("=")[1];
	}
}

const admin = new Client();
const alice = new Client();
const bob = new Client();

const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const unpack = buf => JSON.parse(zlib.gunzipSync(buf).toString("utf8"));
/** Pack a bundle object. The checksum is right unless `sum` is false. */
const pack = (b, {sum = true} = {}) => {
	if (sum) b.sha256 = sha(JSON.stringify(b.data));
	return zlib.gzipSync(Buffer.from(JSON.stringify(b)));
};
const newId = () => crypto.randomUUID().replace(/-/g, "");
const snapshot = () => JSON.stringify([app.store.users.data, app.store.settings.data.contentPolicy ?? null, app.store.characters.all(), app.store.parties.all(), app.store.homebrew.all().map(b => ({...b, verified: null}))]);

async function waitReady (c) {
	for (let i = 0; i < 600; i++) {
		const r = await c.req("GET", "/api/session");
		if (r.data?.data === "ready") return;
		await new Promise(res => setTimeout(res, 50));
	}
	throw new Error("data not ready");
}

async function withLog (fn) {
	const lines = [];
	const orig = console.log;
	console.log = (...a) => lines.push(a.join(" "));
	try {
		return {result: await fn(), lines};
	} finally {
		console.log = orig;
	}
}

const download = (client, passwords = false) => client.req("GET", `/api/admin/backup${passwords ? "?passwords=1" : ""}`);
const preview = (client, buf) => client.req("POST", "/api/admin/restore/preview", {body: buf});
const apply = (client, buf, confirm) => client.req("POST", `/api/admin/restore/apply?confirm=${confirm}`, {body: buf});

let aliceChar;
let bobChar;
let party;
let inviteCode;
let brewId;
const pw = {alice: "alice has a long passphrase", bob: "bob has a long passphrase"};

before(async () => {
	fx = await writeFixtures(await tempDir("ledger-bk-fx-"));
	process.env.FIVETOOLS_DIR = fx;
	const cfg = {...loadConfig({}), storageDir: await tempDir("ledger-bk-st-"), staticDir: path.join(fx, "no-static"), port: 0, host: "127.0.0.1", logRequests: false, backupMaxUploadMb: 1, backupMaxUnpackedMb: 2, backupRateFactor: 20};
	cfg.cacheDir = path.join(cfg.storageDir, "cache");
	app = await createServer(cfg, {log: () => {}});
	setupToken = (await fs.readFile(path.join(cfg.storageDir, "setup-token.txt"), "utf8")).trim();
	const addr = await app.start();
	base = `http://127.0.0.1:${addr.port}`;
	await waitReady(admin);
	assert.equal((await admin.req("POST", "/api/setup", {body: {username: "gamemaster", password: "correct horse battery"}})).status, 201);
	for (const [client, name] of [[alice, "alice"], [bob, "bob"]]) {
		const created = await admin.req("POST", "/api/admin/users", {body: {username: name}});
		assert.equal((await client.req("POST", "/api/login", {body: {username: name, password: created.data.tempPassword}})).status, 200);
		assert.equal((await client.req("POST", "/api/account/password", {body: {current: created.data.tempPassword, next: pw[name]}})).status, 200);
	}
	const data = name => ({...newCharacter({name}), levels: [{class: "fighter|tst", hp: null}]});
	aliceChar = (await alice.req("POST", "/api/characters", {body: {data: data("Alice's Hero")}})).data.character;
	bobChar = (await bob.req("POST", "/api/characters", {body: {data: data("Bob's Rogue")}})).data.character;
	party = (await alice.req("POST", "/api/parties", {body: {name: "The Test Party", ruleset: "2024"}})).data.party;
	inviteCode = party.inviteCode;
	assert.equal((await bob.req("POST", "/api/parties/join", {body: {code: inviteCode, characterId: bobChar.id}})).status, 200);
	assert.equal((await alice.req("POST", "/api/parties/join", {body: {code: inviteCode, characterId: aliceChar.id}})).status, 200);
	assert.equal((await alice.req("POST", `/api/parties/${party.id}/rolls`, {body: {expression: "1d20", characterId: aliceChar.id, lines: [{min: 1, max: 20, text: "A line of a table"}]}})).status, 201);
	const brew = {_meta: {sources: [{json: "BkBrew", full: "Backup Brew"}]}, feat: [{name: "Backup Feat", source: "BkBrew", entries: ["x"]}]};
	brewId = (await admin.req("POST", "/api/homebrew", {body: {json: JSON.stringify(brew), name: "Backup Brew"}})).data.homebrew.id;
	assert.equal((await admin.req("PUT", "/api/admin/content", {body: {mode: "blacklist", sources: ["UA2099"], entities: []}})).status, 202);
	// Secrets that must stay out of every bundle.
	assert.equal((await admin.req("PUT", "/api/admin/settings", {body: {registration: "code", registrationCode: REG_CODE}})).status, 200);
	app.store.settings.data.dataSource = {mode: "url", url: "https://example.invalid/", user: "dsuser", pass: DS_PASS};
	await app.store.settings.save();
	SECRETS.push(REG_CODE, DS_PASS, setupToken, inviteCode, "dsuser", "dataSource", "deviceKey", "sessions", app.store.sessions.data.deviceKey || "no-key-yet");
	for (const c of [admin, alice, bob]) SECRETS.push(c.token, sha(c.token));
});

after(async () => {
	await app.stop();
	delete process.env.FIVETOOLS_DIR;
});

test("only an admin can download or restore", async () => {
	const anon = new Client();
	assert.equal((await download(anon)).status, 401);
	assert.equal((await download(alice)).status, 403);
	assert.equal((await preview(alice, Buffer.from("x"))).status, 403);
	assert.equal((await apply(alice, Buffer.from("x"), "a".repeat(64))).status, 403);
	assert.equal((await preview(anon, Buffer.from("x"))).status, 401);
	const ok = await download(admin);
	assert.equal(ok.status, 200);
	assert.equal(ok.headers.get("content-type"), "application/gzip");
	assert.match(ok.headers.get("content-disposition"), /^attachment; filename="ledger-backup-\d{8}-\d{6}\.json\.gz"$/);
});

test("the bundle has the documented shape and counts", async () => {
	const r = await download(admin);
	const b = unpack(r.buf);
	assert.equal(b.format, "adventurers-ledger-backup");
	assert.equal(b.version, 1);
	assert.equal(b.passwordHashes, false);
	assert.match(b.createdAt, /^\d{4}-\d\d-\d\dT/);
	assert.match(b.appVersion, /^\d+\.\d+\.\d+/);
	assert.deepEqual(b.counts, {users: 3, characters: 2, parties: 1, homebrew: 1, npcs: 0, rollTables: 0});
	assert.equal(b.sha256, sha(JSON.stringify(b.data)));
	assert.deepEqual(Object.keys(b.data).sort(), ["characters", "homebrew", "parties", "settings", "users"]);
	assert.deepEqual(b.data.settings, {contentPolicy: {mode: "blacklist", sources: ["UA2099"], entities: []}});
});

test("no secret is in the bundle, with or without password hashes", async () => {
	const without = zlib.gunzipSync((await download(admin)).buf).toString("utf8");
	const withHashes = zlib.gunzipSync((await download(admin, true)).buf).toString("utf8");
	for (const s of SECRETS) {
		assert.ok(s && s.length > 3, "secret under test is set");
		assert.ok(!without.includes(s), `plain bundle holds a secret: ${s.slice(0, 6)}...`);
		assert.ok(!withHashes.includes(s), `bundle with hashes holds a secret: ${s.slice(0, 6)}...`);
	}
	assert.ok(!without.includes("passHash") && !without.includes("scrypt$"), "no hash without the option");
	assert.equal(unpack((await download(admin, true)).buf).passwordHashes, true);
	assert.match(withHashes, /"passHash":"scrypt\$32768\$8\$3\$/);
	assert.ok(!without.includes('"inviteCode"') && !withHashes.includes('"inviteCode"'), "invite codes stay out");
});

test("a preview changes nothing, and an identical bundle changes nothing", async () => {
	// The server keeps the times of the last changes. They are no part of a bundle, and no difference to it.
	assert.equal((await bob.req("PATCH", `/api/characters/${bobChar.id}`, {body: {sender: "tester-01", version: 0, changes: [{field: "details/age", old: null, value: "20", age: 0}]}})).status, 200);
	assert.ok(app.store.characters.get(bobChar.id).times["details/age"]);
	const bundle = (await download(admin, true)).buf;
	assert.ok(unpack(bundle).data.characters.every(c => !("times" in c)));
	const before = snapshot();
	const r = await preview(admin, bundle);
	assert.equal(r.status, 200);
	assert.match(r.data.confirm, /^[0-9a-f]{64}$/);
	const s = r.data.summary;
	assert.equal(s.characters.identical, 2);
	assert.deepEqual([s.characters.added, s.characters.overwritten.length], [0, 0]);
	assert.equal(s.parties.identical, 1);
	assert.equal(s.homebrew.identical, 1, "the build flag does not make a file differ");
	assert.equal(s.users.unchanged, 3);
	assert.deepEqual([s.users.added.length, s.newAdmins.length, s.conflicts.length, s.repairs], [0, 0, 0, 0]);
	assert.equal(s.contentPolicy.changed, false);
	assert.equal(snapshot(), before);
});

test("round trip: a restore brings back deleted and changed data and keeps every session", async () => {
	const bundle = (await download(admin, true)).buf;
	// Change things after the backup.
	assert.equal((await alice.req("DELETE", `/api/characters/${aliceChar.id}`)).status, 200);
	assert.equal((await alice.req("PUT", `/api/parties/${party.id}`, {body: {name: "Renamed Party"}})).status, 200);
	assert.equal((await admin.req("PUT", "/api/admin/content", {body: {mode: "blacklist", sources: ["UA1111", "UA2222"], entities: []}})).status, 202);
	const changed = snapshot();

	const pv = await preview(admin, bundle);
	assert.equal(pv.status, 200);
	assert.equal(pv.data.summary.characters.added, 1);
	assert.deepEqual(pv.data.summary.parties.overwritten.map(p => p.name), ["The Test Party"]);
	assert.equal(pv.data.summary.contentPolicy.changed, true);

	// No or a wrong confirmation: nothing happens.
	assert.equal((await admin.req("POST", "/api/admin/restore/apply", {body: bundle})).status, 400);
	assert.equal((await apply(admin, bundle, "0".repeat(64))).status, 409);
	assert.equal(snapshot(), changed);

	const {result: done, lines} = await withLog(() => apply(admin, bundle, pv.data.confirm));
	assert.equal(done.status, 200, JSON.stringify(done.data));
	assert.match(done.data.preRestore, /^pre-restore-.*\.json\.gz$/);
	assert.ok(lines.some(l => /^\[audit\] restore applied by "gamemaster"/.test(l)), lines.join("\n"));
	for (const l of lines) for (const s of SECRETS) assert.ok(!l.includes(s), "audit lines hold no secret");

	// Data is back.
	assert.equal((await alice.req("GET", `/api/characters/${aliceChar.id}`)).data.character.name, "Alice's Hero");
	assert.equal((await alice.req("GET", `/api/parties/${party.id}`)).data.party.name, "The Test Party");
	assert.equal((await alice.req("GET", `/api/parties/${party.id}/log`)).data.log.at(-1).text, "A line of a table");
	assert.equal(app.store.parties.get(party.id).inviteCode, inviteCode, "the local invite code stays");
	assert.deepEqual(app.store.settings.data.contentPolicy.sources, ["UA2099"]);
	// The files on disk match memory (a fresh store reads the same documents).
	const onDisk = JSON.parse(await fs.readFile(path.join(app.store.root, "characters", `${aliceChar.id}.json`), "utf8"));
	assert.equal(onDisk.data.name, "Alice's Hero");
	assert.equal(JSON.parse(await fs.readFile(path.join(app.store.root, "settings.json"), "utf8")).contentPolicy.sources[0], "UA2099");
	// Nobody was signed out.
	for (const c of [admin, alice, bob]) assert.equal((await c.req("GET", "/api/session")).data.user !== null, true);
	assert.equal((await admin.req("GET", "/api/admin/users")).status, 200);
	// The pre-restore backup holds the state before the restore, with password hashes.
	const pre = unpack(await fs.readFile(path.join(app.store.root, "pre-restore", done.data.preRestore)));
	assert.equal(pre.passwordHashes, true);
	assert.equal(pre.data.parties[0].name, "Renamed Party");
	assert.deepEqual(pre.data.settings.contentPolicy.sources, ["UA1111", "UA2222"]);
	// No staged file stays behind and the marker is gone.
	// A normal save can still run at this moment, so the test waits for its end.
	const staged = async () => (await Promise.all(["", "characters", "parties", "homebrew"].map(dir => fs.readdir(path.join(app.store.root, dir))))).flat().filter(f => f.endsWith(".tmp"));
	let left = await staged();
	for (let i = 0; i < 40 && left.length; i++) {
		await new Promise(done => setTimeout(done, 50));
		left = await staged();
	}
	assert.deepEqual(left, []);
	await assert.rejects(fs.stat(path.join(app.store.root, "restore-pending.json")));
});

test("a damaged, forged or foreign file is refused", async () => {
	const good = (await download(admin)).buf;
	const refused = async (buf, status, re, why) => {
		const before = snapshot();
		const r = await preview(admin, buf);
		assert.equal(r.status, status, `${why}: ${JSON.stringify(r.data)}`);
		if (re) assert.match(r.data.message, re, why);
		assert.equal(snapshot(), before, why);
	};
	await refused(Buffer.from("plain text, not a bundle"), 400, /gzip/, "not gzip");
	await refused(good.subarray(0, Math.floor(good.length / 2)), 400, /damaged/, "truncated");
	await refused(zlib.gzipSync(Buffer.from("{nope")), 400, /damaged/, "not JSON");
	await refused(zlib.gzipSync(Buffer.from("[]")), 400, /not an Adventurer/, "wrong shape");
	// An edit without a new checksum.
	const edited = unpack(good);
	edited.data.characters[0].data.name = "Edited by hand";
	await refused(pack(edited, {sum: false}), 400, /checksum/, "tampered");
	// An edit with a right checksum still meets the validators.
	const cases = {
		"character is not an object": b => (b.data.characters[0].data = "x"),
		"character owner unknown": b => (b.data.characters[0].ownerId = newId()),
		"character id invalid": b => (b.data.characters[0].id = "../../etc"),
		"character ruleset junk survives as default only": b => (b.data.characters[0].data.levels = "many"),
		"user name invalid": b => (b.data.users[0].username = "x"),
		"user role invalid": b => (b.data.users[0].role = "root"),
		"password hash invalid": b => (b.data.users[1].passHash = "scrypt$999999999$8$3$AA$BB"),
		"party member list too long": b => (b.data.parties[0].members = Array.from({length: 13}, () => ({userId: b.data.users[0].id, characterId: newId(), joinedAt: new Date().toISOString()}))),
		"homebrew data invalid": b => (b.data.homebrew[0].data = {_meta: {sources: [{json: "NoEntries"}]}, spell: []}),
		"homebrew list of left out entries invalid": b => (b.data.homebrew[0].leftOut = {n: "many"}),
		"policy kind unknown": b => (b.data.settings.contentPolicy.entities = [{kind: "banana", name: "x", source: "TST"}]),
		"duplicate character": b => b.data.characters.push(structuredClone(b.data.characters[0])),
		"unknown collection": b => (b.data.sessions = []),
		"unknown top-level field": b => (b.extra = 1),
	};
	for (const [why, mutate] of Object.entries(cases)) {
		const b = unpack(good);
		mutate(b);
		await refused(pack(b), 400, null, why);
	}
	// The same file passes without the edit (the checks above are not trivially failing).
	assert.equal((await preview(admin, pack(unpack(good)))).status, 200);
});

test("an unknown version is refused", async () => {
	const b = unpack((await download(admin)).buf);
	b.version = 2;
	const r = await preview(admin, pack(b));
	assert.equal(r.status, 400);
	assert.match(r.data.message, /Unsupported backup version 2/);
	b.version = "1";
	assert.equal((await preview(admin, pack(b))).status, 400);
	b.version = 1;
	b.format = "other-app-backup";
	assert.equal((await preview(admin, pack(b))).status, 400);
});

test("size limits: upload, unpacked size and number of documents", async () => {
	// Upload over the limit (1 MB in this test server): stopped by the header or while reading.
	assert.equal((await preview(admin, crypto.randomBytes(1.2 * 1024 * 1024))).status, 413);
	// A small file that unpacks to more than the limit (2 MB here).
	const bomb = zlib.gzipSync(Buffer.alloc(3 * 1024 * 1024, 0x20));
	assert.ok(bomb.length < 100 * 1024);
	assert.equal((await preview(admin, bomb)).status, 413);
	// Too many documents.
	const b = unpack((await download(admin)).buf);
	b.data.characters = Array.from({length: 10001}, () => ({}));
	const r = await preview(admin, pack(b));
	assert.equal(r.status, 400);
	assert.match(r.data.message, /Too many characters/);
	// Wrong content type.
	assert.equal((await admin.req("POST", "/api/admin/restore/preview", {body: Buffer.from("x"), headers: {"Content-Type": "application/json"}})).status, 415);
	// A deeply nested bundle.
	assert.equal((await preview(admin, zlib.gzipSync(Buffer.from(`${"[".repeat(300)}${"]".repeat(300)}`)))).status, 400);
});

test("keys that pollute prototypes are refused and pollute nothing", async () => {
	const good = (await download(admin)).buf;
	const text = zlib.gunzipSync(good).toString("utf8");
	for (const key of ["__proto__", "constructor", "prototype"]) {
		const evil = text.replace('"characters":[{', `"characters":[{"${key}":{"polluted":"yes"},`);
		assert.notEqual(evil, text);
		const r = await preview(admin, zlib.gzipSync(Buffer.from(evil)));
		assert.equal(r.status, 400, key);
		assert.match(r.data.message, /forbidden keys/, key);
		assert.equal(({}).polluted, undefined);
		assert.equal(Object.prototype.polluted, undefined);
	}
	// The same keys inside a homebrew file or a character.
	const b = unpack(good);
	const t2 = JSON.stringify(b).replace('"name":"Backup Feat"', '"__proto__":{"polluted":1},"name":"Backup Feat"');
	assert.equal((await preview(admin, zlib.gzipSync(Buffer.from(t2)))).status, 400);
	assert.equal(({}).polluted, undefined);
});

test("a bundle cannot add an admin that the preview did not show, and cannot change a local account", async () => {
	const good = (await download(admin, true)).buf;
	const b = unpack(good);
	const ghostId = newId();
	b.data.users.push({id: ghostId, username: "mallory", role: "admin", createdAt: new Date().toISOString(), disabled: false, mustChangePassword: false});
	b.data.users.find(u => u.username === "alice").role = "admin";
	b.data.users.find(u => u.username === "alice").disabled = true;
	b.data.users.find(u => u.username === "alice").passHash = b.data.users.find(u => u.username === "bob").passHash;
	const evil = pack(b);
	const pv = await preview(admin, evil);
	assert.equal(pv.status, 200);
	assert.deepEqual(pv.data.summary.newAdmins, ["mallory"]);
	assert.deepEqual(pv.data.summary.users.added, [{username: "mallory", role: "admin", hasPassword: false}]);
	// A confirmation from another bundle does not apply this one.
	const other = await preview(admin, good);
	assert.equal((await apply(admin, evil, other.data.confirm)).status, 409);
	assert.equal(app.auth.findUserByName("mallory"), null);
	// With the right confirmation the account arrives, but it cannot sign in and local accounts do not change.
	assert.equal((await apply(admin, evil, pv.data.confirm)).status, 200);
	const mallory = app.auth.findUserByName("mallory");
	assert.equal(mallory.role, "admin");
	assert.equal(mallory.mustChangePassword, true);
	assert.equal(mallory.passHash, null);
	assert.equal(await app.auth.checkCredentials("mallory", "anything at all 12345"), null);
	const a = app.auth.findUserByName("alice");
	assert.deepEqual([a.role, Boolean(a.disabled)], ["user", false]);
	assert.equal(await app.auth.checkCredentials("alice", pw.alice) !== null, true, "alice keeps her own password");
	assert.equal((await alice.req("GET", "/api/admin/users")).status, 403);
	// Clean up for the next tests.
	app.auth.users.splice(app.auth.users.indexOf(mallory), 1);
	await app.store.users.save();
});

test("accounts match by name, and a clash of ids is a conflict", async () => {
	const b = unpack((await download(admin)).buf);
	const stranger = newId();
	b.data.users.push({id: stranger, username: "ALICE2", role: "user", createdAt: new Date().toISOString(), disabled: false, mustChangePassword: false});
	const otherAlice = newId();
	// A bundle account "Bob" with another id maps to the local "bob".
	b.data.users.push({id: otherAlice, username: "Bob", role: "admin", createdAt: new Date().toISOString(), disabled: false, mustChangePassword: false});
	b.data.users = b.data.users.filter(u => u.username !== "bob");
	for (const c of b.data.characters) if (c.id === bobChar.id) c.ownerId = otherAlice;
	for (const p of b.data.parties) for (const m of p.members) if (m.characterId === bobChar.id) m.userId = otherAlice;
	const pv = await preview(admin, pack(b));
	assert.equal(pv.status, 200, JSON.stringify(pv.data));
	assert.deepEqual(pv.data.summary.users.mapped, [{username: "Bob", local: "bob"}]);
	assert.equal(pv.data.summary.newAdmins.length, 0, "a mapped account is not a new admin");
	assert.equal(pv.data.summary.characters.identical, 2, "the owner maps to the local account");

	// The id of a local account with another name.
	const c = unpack((await download(admin)).buf);
	c.data.users.find(u => u.username === "alice").username = "not-alice";
	const clash = await preview(admin, pack(c));
	assert.equal(clash.status, 200);
	assert.equal(clash.data.summary.conflicts[0].kind, "user-id");
	const r = await apply(admin, pack(c), clash.data.confirm);
	assert.equal(r.status, 409);
	assert.equal(r.data.error, "conflicts");
});

test("a failed write rolls everything back", async () => {
	const b = unpack((await download(admin, true)).buf);
	const userId = newId();
	b.data.users.push({id: userId, username: "ghost", role: "user", createdAt: new Date().toISOString(), disabled: false, mustChangePassword: false});
	const trapId = newId();
	const extra = structuredClone(b.data.characters[0]);
	extra.id = trapId;
	extra.ownerId = userId;
	b.data.characters.push(extra);
	b.data.characters.find(c => c.id === aliceChar.id).data.name = "Changed in the bundle";
	b.data.settings.contentPolicy = {mode: "blacklist", sources: ["ROLLBACK"], entities: []};
	const buf = pack(b);
	const pv = await preview(admin, buf);
	assert.equal(pv.status, 200, JSON.stringify(pv.data));
	assert.equal(pv.data.summary.characters.added, 1);
	// A folder where the new character file belongs: renaming the staged file onto it fails.
	const trap = path.join(app.store.root, "characters", `${trapId}.json`);
	await fs.mkdir(trap);
	const before = snapshot();
	const r = await apply(admin, buf, pv.data.confirm);
	assert.equal(r.status, 500, JSON.stringify(r.data));
	assert.equal(r.data.error, "restore_failed");
	assert.equal(snapshot(), before, "memory is as before");
	assert.equal(app.auth.findUserByName("ghost"), null);
	assert.equal(JSON.parse(await fs.readFile(path.join(app.store.root, "users.json"), "utf8")).users.some(u => u.username === "ghost"), false);
	assert.deepEqual(JSON.parse(await fs.readFile(path.join(app.store.root, "settings.json"), "utf8")).contentPolicy.sources, ["UA2099"]);
	const first = aliceChar.id;
	assert.notEqual(JSON.parse(await fs.readFile(path.join(app.store.root, "characters", `${first}.json`), "utf8")).data.name, "Changed in the bundle");
	// The server writes the sessions a short time after a request. This file is not one of the restore, so let it finish.
	await app.store.flush();
	for (const dir of ["", "characters"]) assert.deepEqual((await fs.readdir(path.join(app.store.root, dir))).filter(f => f.endsWith(".tmp")), []);
	// The server still works.
	assert.equal((await alice.req("GET", "/api/characters")).status, 200);
	await fs.rm(trap, {recursive: true});
	// With the folder gone the same restore works.
	const again = await preview(admin, buf);
	assert.equal((await apply(admin, buf, again.data.confirm)).status, 200);
	assert.equal(app.auth.findUserByName("ghost").role, "user");
	assert.equal(app.store.characters.get(trapId).ownerId, userId);
	// Clean up for later tests.
	const first0 = app.store.characters.get(first);
	first0.data.name = "Alice's Hero";
	await app.store.characters.put(first0);
	await app.store.characters.delete(trapId);
	app.auth.users.splice(app.auth.users.indexOf(app.auth.findUserByName("ghost")), 1);
	await app.store.users.save();
});

test("characters that nobody sees in a name do not stop a restore, and the same file changes nothing", async () => {
	const doc = app.store.parties.get(party.id);
	const was = structuredClone(doc);
	const hidden = {...doc.log[0], id: newId(), characterName: "Fro\u200edo", label: "\u202e", text: "a\tb"};
	const {text: _omit, ...old} = {...doc.log[0], id: newId()};
	try {
		await app.store.parties.put({...doc, name: "The\u200e Party\u0007", log: [hidden, old]});
		assert.equal((await alice.req("PUT", `/api/parties/${party.id}/initiative`, {body: {initiative: {started: true, round: 2, turn: 1, combatants: [
			{kind: "npc", name: "O\u200frc", init: 9, hp: 3, hpMax: 7}, {kind: "npc", name: "\u200e", init: 5}, {kind: "pc", characterId: bobChar.id, name: "Bob", init: 3},
		], usedNames: ["Orc\u2069 1"]}}})).status, 200);
		// An older version of the app stored the names as they came.
		const stored = app.store.parties.get(party.id);
		assert.deepEqual(stored.initiative.combatants.map(c => c.name), ["Orc", "?", "Bob"]);
		["O\u200frc", "\u200e"].forEach((name, i) => (stored.initiative.combatants[i].name = name));
		await app.store.parties.put(stored);
		const file = (await download(admin, true)).buf;
		const pv = await preview(admin, file);
		assert.equal(pv.status, 200, JSON.stringify(pv.data));
		assert.equal((await apply(admin, file, pv.data.confirm)).status, 200);
		const back = app.store.parties.get(party.id);
		assert.deepEqual([back.name, back.log.map(e => [e.characterName, e.label, "text" in e]), back.log[0].text], ["The Party", [["Frodo", null, true], [old.characterName, old.label, false]], "a b"]);
		assert.deepEqual([back.initiative.combatants.map(c => c.name), back.initiative.usedNames, back.initiative.turn], [["Orc", "?", "Bob"], ["Orc 1"], 1]);
		// An open page takes only a newer list.
		const {version} = back.initiative;
		assert.ok(version > unpack(file).data.parties[0].initiative.version);
		const same = (await download(admin, true)).buf;
		assert.deepEqual((await preview(admin, same)).data.summary.parties.overwritten, [], "a party with a fight and an old roll");
		await alice.req("PUT", `/api/parties/${party.id}/initiative`, {body: {initiative: {...back.initiative, round: 7}}});
		await alice.req("PUT", `/api/parties/${party.id}/initiative`, {body: {initiative: {...back.initiative, round: 8}}});
		assert.equal((await apply(admin, same, (await preview(admin, same)).data.confirm)).status, 200);
		assert.deepEqual([app.store.parties.get(party.id).initiative.round, app.store.parties.get(party.id).initiative.version > version + 2], [2, true]);
	} finally {
		await app.store.parties.put(was);
	}
});

test("a fight from the page of the DM and the same fight from a file give the same list", async () => {
	const was = structuredClone(app.store.parties.get(party.id));
	const id = n => `fight-00000${n}`;
	const fight = {
		started: true, round: 3, turn: 4, version: 0,
		combatants: [
			{id: id(1), kind: "npc", name: "Orc", init: 19, initBonus: 99, hpMax: 9, conditions: ["prone", "prone"]},
			{id: id(1), kind: "npc", name: "Orc with the same id", init: 18, hp: -2000, hpMax: 9, ac: 300, token: "../x.png"},
			{id: id(2), kind: "pc", name: "Bob", characterId: bobChar.id, init: "12", conditions: ["prone"]},
			{id: id(3), kind: "pc", name: "Bob again", characterId: bobChar.id, init: 11},
			{id: id(4), kind: "pc", name: "Anna", init: "", note: "late"},
			{id: id(7), kind: "npc", name: "No sidekick here", npcId: "npc-00000002", sidekick: true, init: 1},
		],
		waiting: [{id: id(1), kind: "npc", name: "It is there already", arrives: 2}, {id: id(5), kind: "npc", name: "Wolf", npcId: "npc-00000001", sidekick: true, arrives: 0}, {id: id(6), kind: "pc", name: "No player waits"}],
		removed: [{id: id(2), name: "It is back"}, ...Array.from({length: MAX_REMOVED + 5}, (_, i) => ({id: `gone-${100000 + i}`, name: `Rat ${i}`, defeated: true}))],
		usedNames: ["Orc 1", "Orc 1"],
	};
	const list = () => {
		const {version, combatants, ...rest} = app.store.parties.get(party.id).initiative;
		return {...rest, combatants: combatants.map(({id: own, ...c}, i) => (i === 1 ? c : {id: own, ...c}))}; // the second one has a new id
	};
	try {
		const url = `/api/parties/${party.id}/initiative`;
		assert.equal((await alice.req("PUT", url, {body: {initiative: fight}})).status, 200);
		const fromPage = list();
		assert.deepEqual([fromPage.turn, fromPage.combatants.map(c => c.name), fromPage.combatants.at(-1).sidekick, fromPage.waiting.map(c => [c.name, c.arrives, c.sidekick]), fromPage.removed.length, fromPage.removed.at(-1).name, fromPage.usedNames],
			[3, ["Orc", "Orc with the same id", "Bob", "Anna", "No sidekick here"], undefined, [["Wolf", 1, undefined]], MAX_REMOVED, `Rat ${MAX_REMOVED + 4}`, ["Orc 1"]]);
		await app.store.parties.put({...app.store.parties.get(party.id), initiative: fight});
		const {buf} = await download(admin, true);
		assert.equal((await apply(admin, buf, (await preview(admin, buf)).data.confirm)).status, 200);
		assert.deepEqual(list(), fromPage);
	} finally {
		await app.store.parties.put(was);
	}
});

test("party notes and the party treasury survive a restore, and bad ones are refused", async () => {
	const doc = app.store.parties.get(party.id);
	const note = {id: "n".repeat(8) + "abcd", date: "2026-11-25", title: "Session 1", text: "The party met a goblin.\nIt waved.", visible: false, createdAt: "2026-11-25T10:00:00.000Z", updatedAt: "2026-11-25T10:00:00.000Z"};
	const treasury = {coins: {cp: 0, sp: 0, ep: 0, gp: 120, pp: 2}, items: [{id: "i".repeat(8) + "wxyz", name: "Rope", qty: 3, note: "silk", key: null}], history: [{id: "h".repeat(8) + "1234", at: "2026-11-25T10:05:00.000Z", by: "alice", kind: "coins", coins: {gp: 120}}], version: 4};
	doc.notes = [note];
	doc.treasury = treasury;
	// Prepared loot with a full bag, a magic variant in it, and the switch of the party.
	const loot = [{id: "d".repeat(8) + "drop", version: 3, name: "Goblin cave", coins: {cp: 0, sp: 0, ep: 0, gp: 7, pp: 0}, entries: [
		{id: "b".repeat(8) + "bag1", name: "Pouch", qty: 1, note: null, key: "pouch|tst", contents: [
			{id: "c".repeat(8) + "item", name: "+1 Longsword", qty: 1, note: null, key: null, variant: "+1 weapon|tst", base: "longsword|tst"},
		]},
		{id: "e".repeat(8) + "item", name: "Heirloom", qty: 1, note: "old", key: null, weight: 4},
	]}];
	doc.loot = loot;
	const encounters = [{id: "f".repeat(8) + "enco", version: 2, name: "Bridge", monsters: [{key: "test goblin|tst", name: "Test Goblin", cr: "1/4", count: 4, arrives: 3}, {npcId: "n".repeat(12), name: "An NPC that is not here", cr: null, count: 1}], note: "Fog", absent: [], guests: [3], lootId: loot[0].id}];
	doc.encounters = encounters;
	const clocks = [{id: "c".repeat(8) + "lock", name: "The ritual", steps: 6, value: 4, visible: false, version: 5, createdAt: "2026-11-25T10:00:00.000Z"}];
	doc.clocks = clocks;
	const waiting = [{id: "w".repeat(8) + "wait", kind: "npc", name: "Reserve", init: null, initBonus: 1, conditions: [], hidden: false, note: null, hpMax: 9, hp: 5, ac: 12, monsterKey: "test goblin|tst", token: null, arrives: 3, told: true},
		{id: "w".repeat(8) + "npc1", kind: "npc", name: "Mira", init: 4, initBonus: 3, conditions: [], hidden: false, note: null, hpMax: 9, hp: 5, ac: 12, monsterKey: null, npcId: "n".repeat(12), playersName: "Hooded figure", revealed: true, token: null, arrives: 4}];
	const removed = [{id: "r".repeat(8) + "gone", name: "Scout", hidden: true, defeated: false}];
	doc.initiative = {round: 2, turn: 0, started: true, combatants: [], waiting, removed, usedNames: ["Scout", "Scout 2"]};
	doc.playersAddItems = false;
	const leveling = {mode: "xp", averageHp: true, multiclass: false, steps: Array.from({length: 20}, (_, i) => i * 100)};
	doc.leveling = leveling;
	doc.members[0].level = 4;
	await app.store.parties.put(doc);
	const bundle = (await download(admin, true)).buf;
	// Lose both after the backup, then restore.
	delete doc.notes;
	delete doc.treasury;
	delete doc.loot;
	delete doc.encounters;
	delete doc.clocks;
	doc.initiative = {round: 1, turn: 0, started: false, combatants: []};
	delete doc.playersAddItems;
	delete doc.leveling;
	delete doc.members[0].level;
	await app.store.parties.put(doc);
	const pv = await preview(admin, bundle);
	assert.equal(pv.status, 200, JSON.stringify(pv.data));
	assert.equal((await apply(admin, bundle, pv.data.confirm)).status, 200);
	const back = app.store.parties.get(party.id);
	assert.deepEqual(back.notes, [note], "the note is back");
	assert.deepEqual(back.treasury, treasury, "the treasury is back");
	assert.deepEqual(back.loot, loot, "the prepared loot is back");
	assert.deepEqual(back.encounters, encounters, "the encounters are back");
	assert.deepEqual(back.clocks, clocks, "the clocks are back");
	assert.deepEqual(back.initiative.waiting, waiting, "the monsters that arrive later are back");
	assert.deepEqual(back.initiative.removed, removed, "the removed monsters of the fight are back");
	assert.deepEqual(back.initiative.usedNames, ["Scout", "Scout 2"], "the numbers of the fight are back");
	assert.equal(back.playersAddItems, false, "the switch is back");
	assert.deepEqual([back.leveling, back.members[0].level], [leveling, 4], "the rule for the levels is back");

	// A forged bundle with a bad note or a bad treasury is refused before anything changes.
	const forged = mutate => {
		const b = unpack(bundle);
		mutate(b.data.parties.find(p => p.id === party.id));
		return pack(b);
	};
	for (const [label, mutate] of [
		["a note with a control character in the title", p => (p.notes[0].title = "bad\u0000title")],
		["an unknown way to gain levels", p => (p.leveling.mode = "constructor")],
		["experience points that do not grow", p => (p.leveling.steps[5] = 0)],
		["a released level above 20", p => (p.members[0].level = 21)],
		["too many notes", p => (p.notes = Array.from({length: 101}, (_, i) => ({...note, id: `n${String(i).padStart(11, "0")}`})))],
		["a note id that is no id", p => (p.notes[0].id = "../x")],
		["a negative coin", p => (p.treasury.coins.gp = -1)],
		["a loot drop with a bag in a bag", p => (p.loot[0].entries[0].contents[0].contents = [])],
		["an encounter with too many monsters", p => (p.encounters[0].monsters[0].count = 1000)],
		["two encounters with one id", p => p.encounters.push(p.encounters[0])],
		["encounters that are no list", p => (p.encounters = {})],
		["a clock with too many steps", p => (p.clocks[0].steps = 13)],
		["a clock that is more than full", p => (p.clocks[0].value = 7)],
		["a clock with a line break in the name", p => (p.clocks[0].name = "a\nb")],
		["too many clocks", p => (p.clocks = Array.from({length: 21}, (_, i) => ({...clocks[0], id: `c${String(i).padStart(11, "0")}`})))],
		["two clocks with one id", p => p.clocks.push(p.clocks[0])],
		["a variant without a base item", p => delete p.loot[0].entries[0].contents[0].base],
		["a coin that is no number", p => (p.treasury.coins.gp = "many")],
		["a coin type that does not exist", p => (p.treasury.coins.zz = 5)],
		["an item with quantity 0", p => (p.treasury.items[0].qty = 0)],
		["too many items", p => (p.treasury.items = Array.from({length: 201}, (_, i) => ({...treasury.items[0], id: `i${String(i).padStart(11, "0")}`})))],
		["a history with a prototype key", p => (p.treasury.history[0] = JSON.parse("{\"id\":\"hhhhhhhh1234\",\"at\":\"2026-11-25T10:05:00.000Z\",\"__proto__\":{\"x\":1}}"))],
	]) {
		const res = await preview(admin, forged(mutate));
		assert.equal(res.status, 400, label);
	}
	assert.equal(({}).x, undefined);
});

test("what the API accepts comes back: the longest roll and the largest notes", async () => {
	const before = app.store.parties.get(party.id);
	const kept = structuredClone(before);
	const roll = await alice.req("POST", `/api/parties/${party.id}/rolls`, {body: {expression: Array(11).fill("99d999").join("+"), label: "x".repeat(80)}});
	assert.equal(roll.status, 201, JSON.stringify(roll.data));
	assert.ok(JSON.stringify(roll.data.roll).length > 8 * 1024, "longer than the old limit");
	// The titles do not count for the size of all notes, so these are the largest ones.
	before.notes = [];
	for (let i = 0; i < 20; ++i) assert.equal((await alice.req("POST", `/api/parties/${party.id}/notes`, {body: {date: "2026-12-01", title: "T".repeat(80), text: "x".repeat(10000), visible: false}})).status, 201);
	const file = (await download(admin)).buf;
	const pv = await preview(admin, file);
	assert.equal(pv.status, 200, JSON.stringify(pv.data));
	assert.deepEqual(pv.data.summary.leftOut, []);
	await app.store.parties.put(kept);
});

test("a homebrew file with a source that is official now stays out, and the rest comes back", async () => {
	const b = unpack((await download(admin)).buf);
	b.data.homebrew[0].data._meta.sources[0].json = "PHB";
	b.data.parties.find(p => p.id === party.id).log[0].result = {total: 1, parts: Array(20).fill({type: "dice", rolls: Array(200).fill(1000), kept: Array(200).fill(100)})};
	const pv = await preview(admin, pack(b));
	assert.equal(pv.status, 200, JSON.stringify(pv.data));
	assert.deepEqual(pv.data.summary.leftOut.map(x => x.kind).sort(), ["homebrew", "roll"]);
	assert.equal(pv.data.summary.leftOut.find(x => x.kind === "homebrew").name, "Backup Brew");
	assert.equal(pv.data.summary.homebrew.inBundle, 0);
});

test("a member that is not in the file keeps its place and its level", async () => {
	const b = unpack((await download(admin)).buf);
	const p = b.data.parties.find(x => x.id === party.id);
	p.name = "Old name";
	p.members = p.members.filter(m => m.characterId !== bobChar.id);
	b.data.characters = b.data.characters.filter(c => c.id !== bobChar.id);
	const doc = app.store.parties.get(party.id);
	const mine = doc.members.find(m => m.characterId === bobChar.id);
	const old = structuredClone(doc);
	mine.level = 7;
	const file = pack(b);
	assert.equal((await apply(admin, file, (await preview(admin, file)).data.confirm)).status, 200);
	const now = app.store.parties.get(party.id);
	assert.equal(now.name, "Old name");
	assert.deepEqual(now.members.find(m => m.characterId === bobChar.id), {...mine, level: 7});
	await app.store.parties.put(old);
});

test("a character that moved to a newer party stays there, and in no other party", async () => {
	const file = (await download(admin)).buf;
	const newer = (await alice.req("POST", "/api/parties", {body: {name: "The Newer Party", ruleset: "2024"}})).data.party;
	assert.equal((await bob.req("POST", `/api/parties/${party.id}/leave`, {body: {characterId: bobChar.id}})).status, 200);
	assert.equal((await bob.req("POST", "/api/parties/join", {body: {code: newer.inviteCode, characterId: bobChar.id}})).status, 200);
	const pv = await preview(admin, file);
	assert.deepEqual(pv.data.summary.stays, [{name: "Bob's Rogue", party: "The Newer Party"}]);
	assert.equal(pv.data.summary.repairs, 0);
	assert.equal((await apply(admin, file, pv.data.confirm)).status, 200);
	const homes = app.store.parties.all().filter(p => p.members.some(m => m.characterId === bobChar.id)).map(p => p.name);
	assert.deepEqual([homes, app.store.characters.get(bobChar.id).partyId], [["The Newer Party"], newer.id]);
	// Back to the old party for the other tests.
	assert.equal((await bob.req("POST", `/api/parties/${newer.id}/leave`, {body: {characterId: bobChar.id}})).status, 200);
	assert.equal((await bob.req("POST", "/api/parties/join", {body: {code: inviteCode, characterId: bobChar.id}})).status, 200);
	assert.equal((await alice.req("DELETE", `/api/parties/${newer.id}`)).status, 200);
});

test("a restore ends the streams of a member that it removes, and builds the result of a roll again", async () => {
	const b = unpack((await download(admin)).buf);
	const p = b.data.parties.find(x => x.id === party.id);
	const before = [[app.store.parties, party.id], [app.store.characters, bobChar.id]].map(([coll, id]) => [coll, structuredClone(coll.get(id))]);
	const [roll] = p.log;
	const fine = structuredClone(roll.result);
	Object.assign(roll.result, {extra: "x".repeat(500), parts: [...roll.result.parts, "text", {type: "dice", rolls: "many", more: {deep: true}}]});
	p.members = p.members.filter(m => m.characterId !== bobChar.id);
	const stop = new AbortController();
	const open = client => fetch(`${base}/api/parties/${party.id}/events`, {headers: {Cookie: client.cookie}, signal: stop.signal});
	const [gone, stays] = [await open(bob), await open(alice)];
	assert.deepEqual([gone.status, stays.status], [200, 200]);
	const done = await preview(admin, pack(b));
	assert.equal((await apply(admin, pack(b), done.data.confirm)).status, 200);
	assert.ok(!(await gone.text()).includes("event: party"), "the stream ends, and it does not hear of the restore");
	const heard = stays.body.getReader();
	let text = "";
	while (!text.includes("event: party")) text += Buffer.from((await heard.read()).value).toString();
	stop.abort();
	const now = app.store.parties.get(party.id);
	const {result} = now.log.find(e => e.id === roll.id);
	assert.deepEqual(result, {...fine, parts: [...fine.parts, {type: "dice", sign: 1, count: 0, faces: 0, rolls: [], kept: [], subtotal: 0}]});
	roll.result = {parts: []};
	assert.equal((await preview(admin, pack(b))).status, 400, "a roll without a total is none");
	for (const [coll, doc] of before) await coll.put(doc);
});

test("a sidekick that a restore takes from the party goes on as a monster with its last hit points", async () => {
	const npc = (await alice.req("POST", "/api/npcs", {body: {data: {name: "Mira the Mole", playersName: "Hooded figure", token: "bestiary/tokens/T/Mira.webp", dex: 16, ac: [15], hp: {average: 20}, own: ["hp"], sidekick: {class: {key: "lamp|key", name: "Lamp"}, levels: [{hp: 4}], parties: [{id: party.id}]}}}})).data.npc;
	const url = `/api/parties/${party.id}`;
	assert.equal((await alice.req("PUT", `${url}/sidekicks/${npc.id}`, {body: {sharedWith: "all"}})).status, 200);
	const [card] = (await alice.req("GET", `${url}/sidekicks`)).data.sidekicks;
	const {initiative} = (await alice.req("GET", `${url}/initiative`)).data;
	await alice.req("PUT", `${url}/initiative`, {body: {initiative: addCombatants({...initiative, combatants: []}, [newSidekick(card, () => "combat000001")])}});
	await alice.req("POST", `${url}/sidekicks/${npc.id}/hp`, {body: {kind: "damage", n: 13}});
	const b = unpack((await download(admin)).buf);
	Object.assign(b.data.npcs.find(x => x.id === npc.id).data, {sidekick: null});
	const done = await preview(admin, pack(b));
	assert.equal((await apply(admin, pack(b), done.data.confirm)).status, 200);
	const [c] = app.store.parties.get(party.id).initiative.combatants;
	assert.deepEqual([c.sidekick, c.hp, c.hpMax, c.token], [undefined, 7, 20, null]);
	assert.ok(!app.store.parties.get(party.id).sidekicks.some(x => x.npcId === npc.id), "the share is gone");
});

test("the server warns at start-up when an earlier restore did not finish", async () => {
	const lines = [];
	const svc = new BackupService({cfg: {storageDir: await tempDir("ledger-bk-marker-")}, store: app.store, auth: app.auth, data: app.data, log: l => lines.push(l)});
	await svc.checkInterrupted();
	assert.deepEqual(lines, [], "no marker, no warning");
	await fs.writeFile(svc.marker, JSON.stringify({id: "abcd", startedAt: "2026-01-01T00:00:00.000Z", preRestore: "pre-restore-x.json.gz"}));
	await svc.checkInterrupted();
	assert.match(lines[0], /did not finish.*pre-restore-x\.json\.gz/);
});

test("a fresh server takes a backup with password hashes: users sign in again, the admin stays signed in", async () => {
	const bundle = (await download(admin, true)).buf;
	const storageDir = await tempDir("ledger-bk-st2-");
	const cfg2 = {...loadConfig({}), storageDir, staticDir: path.join(fx, "no-static"), port: 0, host: "127.0.0.1", logRequests: false};
	cfg2.cacheDir = path.join(storageDir, "cache");
	const app2 = await createServer(cfg2, {log: () => {}});
	const addr = await app2.start();
	try {
		const url = `http://127.0.0.1:${addr.port}`;
		const root = new Client(url);
		await waitReady(root);
		assert.equal((await root.req("POST", "/api/setup", {body: {username: "gamemaster", password: "another fresh admin pass"}})).status, 201);
		const pv = await preview(root, bundle);
		assert.equal(pv.status, 200, JSON.stringify(pv.data));
		assert.deepEqual(pv.data.summary.users.mapped, [{username: "gamemaster", local: "gamemaster"}]);
		assert.deepEqual(pv.data.summary.users.added.map(u => [u.username, u.hasPassword]), [["alice", true], ["bob", true]]);
		assert.deepEqual(pv.data.summary.newAdmins, []);
		assert.equal((await apply(root, bundle, pv.data.confirm)).status, 200);
		assert.equal((await root.req("GET", "/api/admin/users")).data.users.length, 3);
		const a2 = new Client(url);
		assert.equal((await a2.req("POST", "/api/login", {body: {username: "alice", password: pw.alice}})).status, 200);
		const list = await a2.req("GET", "/api/characters");
		assert.deepEqual(list.data.characters.map(c => c.name), ["Alice's Hero"]);
		assert.equal(list.data.characters[0].partyId, party.id);
		const p2 = (await a2.req("GET", `/api/parties/${party.id}`)).data.party;
		assert.equal(p2.role, "dm");
		assert.equal(p2.members.length, 2);
		assert.notEqual(p2.inviteCode, inviteCode, "a new party gets a new invite code");
		assert.equal((await a2.req("GET", "/api/homebrew")).data.homebrew.length, 1);
		assert.equal(app2.store.settings.data.contentPolicy.sources[0], "ROLLBACK", "the policy of the last restore in this file");
		assert.equal((await root.req("GET", "/api/session")).data.user.username, "gamemaster");
	} finally {
		await app2.stop();
	}
});
