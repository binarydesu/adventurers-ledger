// Integration tests for companions and Wild Shape: monster filters, stat blocks, and the character document.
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
let cookie = null;

async function req (method, url, {body, anonymous = false} = {}) {
	const headers = {"X-Requested-With": "ledger"};
	if (body !== undefined) headers["Content-Type"] = "application/json";
	if (cookie && !anonymous) headers.Cookie = cookie;
	const res = await fetch(base + url, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)});
	const sc = res.headers.get("set-cookie");
	if (sc && !anonymous) cookie = sc.split(";")[0];
	let data = null;
	try {
		data = await res.json();
	} catch { /* not json */ }
	return {status: res.status, data};
}

before(async () => {
	const fx = await writeFixtures(await tempDir("ledger-comp-fx-"));
	process.env.FIVETOOLS_DIR = fx;
	const cfg = {...loadConfig({}), storageDir: await tempDir("ledger-comp-st-"), staticDir: path.join(fx, "no-static"), port: 0, host: "127.0.0.1", logRequests: false};
	cfg.cacheDir = path.join(cfg.storageDir, "cache");
	app = await createServer(cfg, {log: () => {}});
	const addr = await app.start();
	base = `http://127.0.0.1:${addr.port}`;
	for (let i = 0; i < 600; i++) {
		if ((await req("GET", "/api/session", {anonymous: true})).data?.data === "ready") break;
		await new Promise(r => setTimeout(r, 50));
	}
	assert.equal((await req("POST", "/api/setup", {body: {username: "gamemaster", password: "correct horse battery"}})).status, 201);
});

after(async () => {
	await app.stop();
	delete process.env.FIVETOOLS_DIR;
});

const names = r => r.data.results.map(m => m.name);

test("the monster list can be filtered for Wild Shape forms", async () => {
	assert.equal((await req("GET", "/api/data/monsters?type=beast", {anonymous: true})).status, 401);
	const all = await req("GET", "/api/data/monsters?type=beast&maxCr=1/2&noFly=1");
	assert.equal(all.status, 200);
	assert.deepEqual(names(all), ["Mock Rat", "Mock Wolf", "Mock Crocodile"], "sorted by CR and name; no flyer, no bear (CR 1), no fiend");
	assert.deepEqual(names(await req("GET", "/api/data/monsters?type=beast&maxCr=1/8&noFly=1&noSwim=1")), ["Mock Rat"]);
	assert.deepEqual(names(await req("GET", "/api/data/monsters?type=beast&maxCr=2")), ["Mock Rat", "Mock Raven", "Mock Wolf", "Mock Crocodile", "Mock Eagle", "Mock Bear"]);
	assert.deepEqual(names(await req("GET", "/api/data/monsters?type=beast&maxCr=0")), ["Mock Rat", "Mock Raven"]);
	assert.deepEqual(names(await req("GET", "/api/data/monsters?type=beast&q=wo")), ["Mock Wolf"], "a name search works inside the filter");
	assert.deepEqual(names(await req("GET", "/api/data/monsters?type=beast&maxCr=1/2&noFly=1&q=mock")), ["Mock Rat", "Mock Wolf", "Mock Crocodile"], "name search keeps the filter");
	assert.deepEqual((await req("GET", "/api/data/monsters")).data.results, [], "no search text and no filter: nothing");
	assert.deepEqual((await req("GET", "/api/data/monsters?type=%3Cscript%3E&maxCr=abc")).data.results, [], "invalid filter values are ignored");
});

test("the monster browser gets the whole bestiary as short rows in one request", async () => {
	assert.equal((await req("GET", "/api/data/monsters?list=1", {anonymous: true})).status, 401);
	const r = await req("GET", "/api/data/monsters?list=1");
	assert.equal(r.status, 200);
	const listed = r.data.monsters.map(m => m[0]);
	for (const name of ["Mock Rat", "Mock Wolf", "Mock Eagle", "Mock Imp", "Test Goblin"]) assert.ok(listed.includes(name), name);
	assert.ok(r.data.monsters.every(m => m.length === (m[0] === "Test Goblin" ? 11 : 7)), "short rows: more values only where the data has them");
	assert.ok(!JSON.stringify(r.data).includes("Sharp Nose"), "no stat blocks");
	// The browser keeps the answer and asks again with the ETag.
	const raw = headers => fetch(`${base}/api/data/monsters?list=1`, {headers: {Cookie: cookie, ...headers}});
	const first = await raw({"Accept-Encoding": "gzip"});
	assert.equal(first.headers.get("content-encoding"), "gzip");
	assert.equal(first.headers.get("cache-control"), "private, no-cache");
	const etag = first.headers.get("etag");
	assert.ok(etag);
	await first.arrayBuffer();
	assert.equal((await raw({"If-None-Match": etag})).status, 304);
	assert.equal((await fetch(`${base}/api/data/monsters?list=1`, {headers: {"If-None-Match": etag}})).status, 401, "the ETag does not replace the sign-in");
});

test("the stat block of a monster has the values of the data and no markup that could run", async () => {
	assert.equal((await req("GET", "/api/data/monster?k=mock%20wolf%7Ctst", {anonymous: true})).status, 401);
	const r = await req("GET", `/api/data/monster?k=${encodeURIComponent("Mock Wolf|TST")}`);
	assert.equal(r.status, 200);
	const m = r.data.monster;
	assert.deepEqual([m.name, m.ac, m.hp, m.speedText, m.abil], ["Mock Wolf", 13, 11, "40 ft.", [12, 15, 12, 3, 12, 6]]);
	assert.equal(m.actions[1].name, "Bite");
	assert.equal((await req("GET", "/api/data/monster?k=nobody%7Ctst")).status, 404);
	assert.equal((await req("GET", "/api/data/monster")).status, 404);
	assert.equal((await req("GET", `/api/data/monster?k=${"x".repeat(5000)}`)).status, 404);
	// Without data, the server does not say that the monster is missing.
	const {compendium} = app.data;
	app.data.compendium = null;
	try {
		assert.equal((await req("GET", "/api/data/monster?k=mock%20wolf%7Ctst")).status, 503);
	} finally {
		app.data.compendium = compendium;
	}
});

test("companions and Wild Shape state are stored with the character and validated", async () => {
	const data = {...newCharacter({name: "Druid"}), levels: [{class: "druid|ts1", hp: null}], companions: [{id: "cmp1", monster: "mock raven|tst", name: "Poe", role: "familiar", hpMax: 1, notes: "Brings gifts"}]};
	const created = await req("POST", "/api/characters", {body: {data}});
	assert.equal(created.status, 201);
	const id = created.data.character.id;
	const got = await req("GET", `/api/characters/${id}`);
	assert.deepEqual(got.data.character.data.companions, data.companions);

	const state = {...got.data.character.data.state, companionHp: {cmp1: {current: 0, temp: 0}}, wildShape: {form: "mock wolf|tst", name: "Mock Wolf", hp: 6, hpMax: 11, pool: true}};
	const patched = await req("PATCH", `/api/characters/${id}/state`, {body: {state}});
	assert.equal(patched.status, 200);
	assert.deepEqual(patched.data.state.wildShape, state.wildShape);
	assert.deepEqual(patched.data.state.companionHp, {cmp1: {current: 0, temp: 0}});
	const again = await req("GET", `/api/characters/${id}`);
	assert.deepEqual(again.data.character.data.state.wildShape, state.wildShape);

	const badState = await req("PATCH", `/api/characters/${id}/state`, {body: {state: {...state, wildShape: {form: "x|y", name: "x", hp: 1, hpMax: 1e9, pool: true}}}});
	assert.equal(badState.status, 400);
	const tooMany = {...data, companions: Array.from({length: 13}, (_, i) => ({id: `c${i}`, monster: "m|x", name: "n", hpMax: 1}))};
	assert.equal((await req("PUT", `/api/characters/${id}`, {body: {data: tooMany, version: again.data.character.version}})).status, 400);
	const evil = {...data, companions: [{id: "__proto__", monster: "m|x", name: "n", hpMax: 1}]};
	assert.equal((await req("PUT", `/api/characters/${id}`, {body: {data: evil, version: again.data.character.version}})).status, 400);
	const xss = {...data, companions: [{id: "a", monster: "m|x", name: "<img src=x onerror=alert(1)>", hpMax: 1, notes: "<script>"}]};
	const saved = await req("PUT", `/api/characters/${id}`, {body: {data: xss, version: again.data.character.version}});
	assert.equal(saved.status, 200, "text is stored as text; the client renders it as text");
});

test("a monster that the admin hides is gone from the list and the stat blocks", async () => {
	const put = await req("PUT", "/api/admin/content", {body: {mode: "blacklist", sources: [], entities: [{kind: "monster", name: "Mock Wolf", source: "TST"}]}});
	assert.equal(put.status, 202);
	await app.data.rebuild();
	assert.equal((await req("GET", "/api/data/monster?k=mock%20wolf%7Ctst")).status, 404);
	assert.ok(!names(await req("GET", "/api/data/monsters?type=beast")).includes("Mock Wolf"));
	const listed = (await req("GET", "/api/data/monsters?list=1")).data.monsters.map(m => m[0]);
	assert.ok(!listed.includes("Mock Wolf") && listed.includes("Mock Bear"), "the browser list follows the content policy too");
	assert.equal((await req("GET", "/api/data/monster?k=mock%20bear%7Ctst")).status, 200);
});

test("the hit points of removed companions do not block those of a new one", async () => {
	const companion = id => ({id, monster: "mock raven|tst", name: "Poe", role: "familiar", hpMax: 4, notes: null});
	const created = await req("POST", "/api/characters", {body: {data: {...newCharacter({name: "Summoner"}), companions: [companion("new1")]}}});
	const {id, version, data} = created.data.character;
	const companionHp = Object.fromEntries(["new1", ...Array.from({length: 12}, (_, i) => `old${i}`)].map(k => [k, {current: 1, temp: 0}]));
	const patched = await req("PATCH", `/api/characters/${id}/state`, {body: {state: {...data.state, companionHp}}});
	assert.equal(patched.status, 200);
	assert.deepEqual(patched.data.state.companionHp, {new1: {current: 1, temp: 0}});
	// The removal of the companion also removes its hit points.
	const saved = await req("PUT", `/api/characters/${id}`, {body: {data: {...data, companions: [], state: patched.data.state}, version: version + 1}});
	assert.equal(saved.status, 200);
	assert.deepEqual(saved.data.character.data.state.companionHp, {});
});
