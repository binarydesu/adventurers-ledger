// Requests with a body that no page sends, and texts from outside in the log.
import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import {tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {loadConfig} from "../../server/config.js";
import {createServer} from "../../server/index.js";
import {newCharacter} from "../../shared/character.js";

let app;
let base;
let cookie = null;
const lines = [];
const kept = {log: console.log, error: console.error};

async function send (method, url, body) {
	const res = await fetch(base + url, {method, headers: {"X-Requested-With": "ledger", "Content-Type": "application/json", ...(cookie ? {Cookie: cookie} : {})}, body: typeof body === "string" ? body : JSON.stringify(body)});
	cookie = res.headers.get("set-cookie")?.split(";")[0] || cookie;
	return {status: res.status, data: await res.json().catch(() => null)};
}

before(async () => {
	process.env.FIVETOOLS_DIR = await writeFixtures(await tempDir("ledger-input-fx-"));
	const app0 = await createServer({...loadConfig({}), storageDir: await tempDir("ledger-input-"), port: 0, host: "127.0.0.1", logRequests: false}, {log: m => lines.push(m)});
	app = app0;
	base = `http://127.0.0.1:${(await app.start()).port}`;
	for (const k of ["log", "error"]) console[k] = (...a) => lines.push(a.join(" "));
	assert.equal((await send("POST", "/api/setup", {username: "admin", password: "correct horse battery"})).status, 201);
});
after(async () => {
	Object.assign(console, kept);
	await app.stop({grace: 100});
	delete process.env.FIVETOOLS_DIR;
});

test("a body that is not an object, or that has a reserved name, is a bad request", async () => {
	for (const url of ["/api/login", "/api/characters", "/api/parties", "/api/parties/join"]) for (const body of ["null", "[]", "5", "\"x\""]) assert.equal((await send("POST", url, body)).status, 400, `${url} ${body}`);
	assert.equal((await send("POST", "/api/login", {username: {toString: 1}, password: {}})).status, 401);
	const good = newCharacter({name: "Ada"});
	for (const wrong of [{choices: {toString: "x"}}, {pools: {valueOf: ["x"]}}, {subclasses: {CONSTRUCTOR: "x"}}]) assert.equal((await send("POST", "/api/characters", {data: {...good, ...wrong}})).status, 400, JSON.stringify(wrong));
	assert.equal((await send("POST", "/api/characters", {data: good})).status, 201);
	const brew = {_meta: {sources: [{json: "ODD", full: {toString: 1}, abbreviation: [], authors: [{toString: 1}], version: 2}]}, race: [{name: "Odd", source: "ODD"}, {name: "Lost", source: {toString: 1}}], raceFluff: [{name: "Odd", source: {toString: 1}}]};
	const uploaded = await send("POST", "/api/homebrew", {name: "odd.json", json: JSON.stringify(brew)});
	assert.equal(uploaded.status, 201);
	assert.equal(uploaded.data.homebrew.count, 1);
	assert.deepEqual(lines.filter(l => l.startsWith("[error")), []);
});

test("a user name cannot write lines into the log", async () => {
	const name = "x\n[security] made up\u001b[31m\u202e";
	assert.equal((await send("POST", "/api/login", {username: name, password: "wrong"})).status, 401);
	const found = lines.filter(l => l.includes("made up"));
	assert.equal(found.length, 1);
	assert.match(found[0], /^\[security\] failed login for "x\\n\[security\] made up\\u001b\[31m\\u202e" from [\d.:a-f]+$/);
});
