// Several homebrew files in one step (POST /api/homebrew/bulk), and changes while a data build runs.
import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {loadConfig} from "../../server/config.js";
import {createServer} from "../../server/index.js";

let app;
let base;

class Client {
	constructor () {
		this.cookie = null;
	}

	async req (method, url, {body, headers = {}} = {}) {
		const h = {"X-Requested-With": "ledger", ...headers};
		if (body !== undefined && !h["Content-Type"]) h["Content-Type"] = "application/json";
		if (this.cookie) h.Cookie = this.cookie;
		const res = await fetch(base + url, {method, headers: h, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body)});
		const sc = res.headers.get("set-cookie");
		if (sc) this.cookie = sc.split(";")[0];
		return {status: res.status, data: await res.json().catch(() => null)};
	}

	bulk (action, ids) {
		return this.req("POST", "/api/homebrew/bulk", {body: {action, ids}});
	}
}

const admin = new Client();
const alice = new Client();
const bob = new Client();

/** Wait until no data build runs and none is queued. */
async function idle () {
	while (app.data.building) await app.data.building;
}

before(async () => {
	const fx = await writeFixtures(await tempDir("ledger-brew-fx-"));
	process.env.FIVETOOLS_DIR = fx;
	const cfg = {...loadConfig({}), storageDir: await tempDir("ledger-brew-st-"), staticDir: path.join(fx, "no-static"), port: 0, host: "127.0.0.1", logRequests: false};
	cfg.cacheDir = path.join(cfg.storageDir, "cache");
	app = await createServer(cfg, {log: () => {}});
	const addr = await app.start();
	base = `http://127.0.0.1:${addr.port}`;
	for (let i = 0; i < 600 && app.data.status.state !== "ready"; i++) await new Promise(res => setTimeout(res, 50));
	await idle();
	assert.equal((await admin.req("POST", "/api/setup", {body: {username: "gamemaster", password: "correct horse battery"}})).status, 201);
	for (const [client, name] of [[alice, "alice"], [bob, "bob"]]) {
		const created = await admin.req("POST", "/api/admin/users", {body: {username: name}});
		assert.equal((await client.req("POST", "/api/login", {body: {username: name, password: created.data.tempPassword}})).status, 200);
		assert.equal((await client.req("POST", "/api/account/password", {body: {current: created.data.tempPassword, next: `${name} has a long passphrase`}})).status, 200);
	}
	assert.equal((await admin.req("PUT", "/api/admin/settings", {body: {homebrewUploads: "users"}})).status, 200);
});

after(async () => {
	await app.stop();
	delete process.env.FIVETOOLS_DIR;
});

/** One synthetic file. As in real files, the source id differs from the abbreviation. */
async function upload (client, key, name = `Bulk ${key}`) {
	const id = `BulkSource${key}`;
	const json = JSON.stringify({_meta: {sources: [{json: id, abbreviation: `B:${key}`, full: name}]}, feat: [{name: `${key} Feat`, source: id, entries: ["x"]}]});
	const res = await client.req("POST", "/api/homebrew", {body: {json, name}});
	assert.equal(res.status, 201, JSON.stringify(res.data));
	return res.data.homebrew.id;
}

const rows = async () => new Map((await admin.req("GET", "/api/homebrew")).data.homebrew.map(b => [b.id, b]));
const inData = key => (app.data.compendium?.sources || []).some(s => String(s.id).toLowerCase() === `bulksource${key}`.toLowerCase());
const onDisk = async id => fs.access(path.join(app.store.root, "homebrew", `${id}.json`)).then(() => true, () => false);

/** Count the build processes that start from now on. */
function countBuilds () {
	const orig = app.data.runWorker;
	const spy = {n: 0, restore: () => (app.data.runWorker = orig)};
	app.data.runWorker = function (...args) {
		spy.n++;
		return orig.apply(this, args);
	};
	return spy;
}

/** Collect console.log lines while `fn` runs: the audit lines of the API go there. */
async function logged (fn) {
	const lines = [];
	const orig = console.log;
	console.log = (...args) => lines.push(args.join(" "));
	try {
		await fn();
	} finally {
		console.log = orig;
	}
	return lines.filter(l => l.startsWith("[audit]"));
}

const ids = {};

test("bulk: a user cannot delete or switch the files of others", async () => {
	ids.bobOne = await upload(bob, "BobOne");
	ids.bobTwo = await upload(bob, "BobTwo");
	await idle();
	const builds = countBuilds();
	try {
		for (const action of ["disable", "enable", "delete"]) {
			const res = await alice.bulk(action, [ids.bobOne, ids.bobTwo]);
			assert.equal(res.status, 200, action);
			assert.deepEqual(res.data.done, [], action);
			assert.deepEqual(res.data.failed, [{id: ids.bobOne, name: "Bulk BobOne", reason: "forbidden"}, {id: ids.bobTwo, name: "Bulk BobTwo", reason: "forbidden"}], action);
		}
		await idle();
		assert.equal(builds.n, 0, "a refused request builds nothing");
	} finally {
		builds.restore();
	}
	const list = await rows();
	for (const id of [ids.bobOne, ids.bobTwo]) {
		assert.equal(list.get(id).disabled, false);
		assert.ok(await onDisk(id));
	}
});

test("bulk: a file that fails is reported by name, and the other files are still handled", async () => {
	ids.aliceOne = await upload(alice, "AliceOne");
	await idle();
	const gone = "0123456789abcdef0123456789abcdef";
	const res = await alice.bulk("delete", [ids.bobOne, gone, ids.aliceOne]);
	assert.equal(res.status, 200);
	assert.deepEqual(res.data.done, [ids.aliceOne]);
	assert.deepEqual(res.data.failed, [{id: ids.bobOne, name: "Bulk BobOne", reason: "forbidden"}, {id: gone, name: null, reason: "not_found"}]);
	const list = await rows();
	assert.ok(!list.has(ids.aliceOne), "the own file is gone");
	assert.ok(list.has(ids.bobOne), "the file of bob stays");
	assert.ok(!await onDisk(ids.aliceOne));
});

test("bulk: a failed save is reported, and the other files are still deleted", async () => {
	const stuck = await upload(admin, "Stuck");
	const free = await upload(admin, "Free");
	await idle();
	const orig = app.store.homebrew.delete;
	app.store.homebrew.delete = function (id) {
		if (id === stuck) return Promise.reject(new Error("disk says no"));
		return orig.call(this, id);
	};
	const origError = console.error;
	console.error = () => {};
	try {
		const res = await admin.bulk("delete", [stuck, free]);
		assert.equal(res.status, 200);
		assert.deepEqual(res.data.done, [free]);
		assert.deepEqual(res.data.failed, [{id: stuck, name: "Bulk Stuck", reason: "failed"}]);
		assert.ok(!JSON.stringify(res.data).includes("disk says no"), "no internal details");
	} finally {
		app.store.homebrew.delete = orig;
		console.error = origError;
	}
	await idle();
	assert.equal((await admin.bulk("delete", [stuck])).status, 200);
});

test("bulk: an admin handles the files of several users, with one data build per call", async () => {
	ids.admin = await upload(admin, "Admin");
	ids.aliceTwo = await upload(alice, "AliceTwo", "Line\nbreak \"quoted\"");
	await idle();
	const all = [ids.bobOne, ids.bobTwo, ids.admin, ids.aliceTwo];
	const keys = ["BobOne", "BobTwo", "Admin", "AliceTwo"];
	for (const k of keys) assert.ok(inData(k), `${k} is in the data`);

	const step = async action => {
		const builds = countBuilds();
		let res;
		let audit;
		try {
			audit = await logged(async () => {
				res = await admin.bulk(action, all);
				await idle();
			});
		} finally {
			builds.restore();
		}
		assert.equal(res.status, 200);
		assert.deepEqual(res.data, {done: all, failed: []});
		return {builds: builds.n, audit};
	};

	const off = await step("disable");
	assert.equal(off.builds, 1, "four files, one build");
	for (const k of keys) assert.ok(!inData(k), `${k} left the data`);
	assert.deepEqual([...(await rows()).values()].filter(b => all.includes(b.id)).map(b => b.disabled), [true, true, true, true]);
	assert.equal(off.audit.length, 4, "one audit line per file");
	assert.ok(off.audit.includes("[audit] homebrew \"Bulk BobOne\" switched off by \"gamemaster\""), off.audit.join("\n"));
	assert.ok(off.audit.every(l => !l.includes("\n")), "a name cannot add a log line");

	const again = await step("disable");
	assert.equal(again.builds, 0, "nothing changes, so nothing builds");
	assert.deepEqual(again.audit, []);

	const on = await step("enable");
	assert.equal(on.builds, 1);
	for (const k of keys) assert.ok(inData(k), `${k} is back`);
	assert.ok(on.audit.includes("[audit] homebrew \"Bulk Admin\" switched on by \"gamemaster\""), on.audit.join("\n"));

	const removed = await step("delete");
	assert.equal(removed.builds, 1);
	assert.equal(removed.audit.length, 4);
	assert.ok(removed.audit.includes("[audit] homebrew \"Bulk BobTwo\" removed by \"gamemaster\""), removed.audit.join("\n"));
	for (const k of keys) assert.ok(!inData(k), `${k} is gone`);
	const list = await rows();
	for (const id of all) {
		assert.ok(!list.has(id));
		assert.ok(!await onDisk(id));
	}
});

test("bulk: the uploader handles own files, and an id that comes twice counts once", async () => {
	const own = await upload(bob, "BobOwn");
	await idle();
	assert.deepEqual((await bob.bulk("disable", [own, own])).data, {done: [own], failed: []});
	assert.equal((await rows()).get(own).disabled, true);
	assert.deepEqual((await bob.bulk("delete", [own, own])).data, {done: [own], failed: []});
});

test("bulk: unsigned, cross-site and malformed requests change nothing", async () => {
	const id = await upload(admin, "Safe");
	await idle();
	const post = (client, body, headers) => client.req("POST", "/api/homebrew/bulk", {body, headers});
	const good = {action: "delete", ids: [id]};
	assert.equal((await post(new Client(), good)).status, 401);
	const noHeader = await fetch(`${base}/api/homebrew/bulk`, {method: "POST", headers: {"Content-Type": "application/json", Cookie: admin.cookie}, body: JSON.stringify(good)});
	assert.equal(noHeader.status, 403, "CSRF: the custom header is needed");
	assert.equal((await post(admin, good, {Origin: "https://evil.example"})).status, 403);
	assert.equal((await post(admin, good, {"Sec-Fetch-Site": "cross-site"})).status, 403);
	assert.equal((await post(admin, JSON.stringify(good), {"Content-Type": "text/plain"})).status, 415);

	const bad = {
		"no object": "null",
		"a list as body": "[]",
		"no action": {ids: [id]},
		"unknown action": {action: "release", ids: [id]},
		"an inherited name as action": {action: "toString", ids: [id]},
		"no ids": {action: "delete"},
		"ids is a text": {action: "delete", ids: id},
		"empty list": {action: "delete", ids: []},
		"a number": {action: "delete", ids: [id, 12345678]},
		"a path": {action: "delete", ids: [id, "../../users"]},
		"too short": {action: "delete", ids: [id, "abc"]},
		"a nested list": {action: "delete", ids: [id, [id]]},
		"101 ids": {action: "delete", ids: [id, ...Array.from({length: 100}, (_, i) => `missing${String(i).padStart(8, "0")}`)]},
	};
	for (const [label, body] of Object.entries(bad)) assert.equal((await post(admin, body)).status, 400, label);
	assert.equal((await post(admin, {action: "delete", ids: [id], pad: "x".repeat(20_000)})).status, 413);
	assert.equal((await rows()).get(id)?.disabled, false, "the file is still there and on");
	// 100 ids are the limit.
	const full = await admin.bulk("delete", [id, ...Array.from({length: 99}, (_, i) => `missing${String(i).padStart(8, "0")}`)]);
	assert.equal(full.status, 200);
	assert.deepEqual(full.data.done, [id]);
	assert.equal(full.data.failed.length, 99);
});

// A build that runs while a file is deleted must not save the file again. The tests hold that build until
// the delete is done. With `fail`, the held build then ends as a broken memory budget does.
for (const [how, remove] of [
	["the single route", id => admin.req("DELETE", `/api/homebrew/${id}`)],
	["the bulk route", id => admin.bulk("delete", [id])],
]) {
	for (const fail of [false, true]) {
		test(`a file deleted with ${how} stays deleted when the running build ${fail ? "fails" : "ends"}`, async () => {
			await idle();
			// The upload starts a build with the new, not yet verified file.
			const key = `Race${how.includes("bulk") ? "Bulk" : "Single"}${fail ? "Fail" : "Ok"}`;
			const orig = app.data.runWorker;
			let release;
			const gate = new Promise(resolve => (release = resolve));
			app.data.runWorker = async function (brews, revalidate) {
				if (!brews.some(b => b.name === `Bulk ${key}`)) return orig.call(this, brews, revalidate);
				await gate;
				if (fail) throw Object.assign(new Error("Data build ran out of memory"), {resource: true});
				return orig.call(this, brews, revalidate);
			};
			const origLog = app.data.log;
			app.data.log = () => {};
			let id;
			try {
				id = await upload(admin, key);
				assert.ok(app.data.building, "the build runs");
				assert.equal((await remove(id)).status, 200);
				release();
				await idle();
			} finally {
				release();
				app.data.runWorker = orig;
				app.data.log = origLog;
			}
			assert.ok(!(await rows()).has(id), "not listed again");
			assert.ok(!await onDisk(id), "not on disk again");
			assert.ok(!inData(key));
		});
	}
}

test("bulk: calls are limited per user", async () => {
	let limited = false;
	for (let i = 0; i < 40 && !limited; i++) limited = (await alice.bulk("delete", ["0123456789abcdef0123456789abcdef"])).status === 429;
	assert.ok(limited, "rate limit kicks in");
	assert.equal((await admin.bulk("delete", ["0123456789abcdef0123456789abcdef"])).status, 200, "another user is not affected");
});

test("the data check reports what a file has and the app cannot use, to its uploader and to admins", async () => {
	const feat = (name, source, more) => ({name, source, entries: ["x"], ...more});
	const json = JSON.stringify({_meta: {sources: [{json: "CheckSource"}]}, feat: [feat("Rider", "CheckSource", {skillProficiencies: [{riding: true}]}), feat("Lost", "OtherSource")]});
	const up = await alice.req("POST", "/api/homebrew", {body: {json, name: "Check"}});
	assert.equal(up.status, 201);
	const {id} = up.data.homebrew;
	await idle();
	const listed = (await alice.req("GET", "/api/homebrew")).data.homebrew.find(b => b.id === id);
	assert.equal(listed.findings, 2);
	const found = (await alice.req("GET", `/api/homebrew/${id}/findings`)).data;
	assert.deepEqual(found.rows.map(r => [r.code, r.field, r.value, r.names]), [["source", "source", undefined, ["Lost"]], ["value", "skillProficiencies", "riding", ["Rider"]]]);
	assert.equal((await admin.req("GET", `/api/homebrew/${id}/findings`)).status, 200);
	assert.equal((await bob.req("GET", `/api/homebrew/${id}/findings`)).status, 403);
	assert.equal((await admin.req("GET", "/api/homebrew/nothing/findings")).status, 404);
	assert.equal((await alice.req("GET", "/api/admin/data/findings")).status, 403);
	const official = (await admin.req("GET", "/api/admin/data/findings")).data;
	assert.deepEqual(official.rows.map(r => [r.code, r.value]), [["ref", "light"], ["ref", "song of moss"]], "the fixtures name two spells that they do not have");
	const status = (await admin.req("GET", "/api/admin/status")).data.data;
	assert.deepEqual([status.findings, status.brewFindings], [2, 2]);
	await alice.req("DELETE", `/api/homebrew/${id}`);
	await idle();
});

test("5etools data that lost most of a list does not replace the data that works", async () => {
	const file = path.join(process.env.FIVETOOLS_DIR, "data", "races.json");
	const before = await fs.readFile(file, "utf8");
	const count = () => app.data.compendium.counts.race;
	const had = count();
	await fs.writeFile(file, JSON.stringify({species: JSON.parse(before).race}));
	try {
		await app.data.rebuild({revalidate: true});
		assert.equal(count(), had);
		assert.equal(app.data.status.state, "ready");
		assert.match(app.data.status.error, /race: 0 instead of \d+/);
	} finally {
		await fs.writeFile(file, before);
	}
	await app.data.rebuild({revalidate: true});
	assert.equal(app.data.status.error, null);
});
