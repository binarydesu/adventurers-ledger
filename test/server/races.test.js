// Two requests at the same time: what one of them does while the other one waits for a body or for a hash.
import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import {tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {loadConfig} from "../../server/config.js";
import {createServer} from "../../server/index.js";
import {newCharacter} from "../../shared/character.js";

let app;
let port;
let cookie;

/** Send a request. `between` runs after the first half of the body. */
function req (method, url, body, {between = null, headers = {}} = {}) {
	const text = body === undefined ? "" : JSON.stringify(body);
	return new Promise((resolve, reject) => {
		const r = http.request({port, host: "127.0.0.1", method, path: url, headers: {"X-Requested-With": "ledger", "Content-Type": "application/json", "Content-Length": Buffer.byteLength(text), ...(cookie ? {Cookie: cookie} : {}), ...headers}}, async res => {
			const chunks = await res.toArray();
			resolve({status: res.statusCode, data: JSON.parse(Buffer.concat(chunks).toString() || "null"), cookie: res.headers["set-cookie"]?.[0].split(";")[0]});
		});
		r.on("error", reject);
		if (!between) return r.end(text);
		r.write(text.slice(0, 5));
		// The server has read the head of the request when the next answers come.
		setTimeout(() => between().then(() => r.end(text.slice(5)), reject), 50);
	});
}
const ok = async (...args) => {
	const r = await req(...args);
	assert.ok(r.status < 300, `${args[0]} ${args[1]}: ${r.status} ${JSON.stringify(r.data)}`);
	return r.data;
};

before(async () => {
	const fx = await writeFixtures(await tempDir("ledger-races-fx-"));
	process.env.FIVETOOLS_DIR = fx;
	const storageDir = await tempDir("ledger-races-st-");
	app = await createServer({...loadConfig({}), storageDir, cacheDir: path.join(storageDir, "cache"), staticDir: path.join(fx, "no-static"), port: 0, host: "127.0.0.1", logRequests: false}, {log: () => {}});
	port = (await app.start()).port;
	cookie = (await req("POST", "/api/setup", {username: "admin", password: "correct horse battery"})).cookie;
	await ok("PUT", "/api/admin/settings", {registration: "open"});
});
after(async () => {
	delete process.env.FIVETOOLS_DIR;
	await app.stop();
});

test("two registrations of one name at the same time give one account", async () => {
	const answers = await Promise.all(["Twin", "twin"].map(username => req("POST", "/api/register", {username, password: "twins have a password"}, {headers: {Cookie: ""}})));
	assert.deepEqual(answers.map(a => a.status).sort(), [201, 409]);
	assert.equal(answers.find(a => a.status === 409).data.error, "username_taken");
	assert.equal(app.store.users.data.users.filter(u => u.username.toLowerCase() === "twin").length, 1);
});

test("a party that somebody deletes while a body arrives stays deleted", async () => {
	const routes = [
		["PUT", () => "", {name: "Late"}], // server/api.js
		["POST", () => "/signal", {kind: "short"}],
		["PUT", () => "/initiative", {initiative: {combatants: [], round: 1, turn: 0}}],
		["POST", () => "/notes", {title: "Late", text: "Text"}], // server/notes.js
		["PUT", note => `/notes/${note.id}`, {title: "Late", text: "Text"}],
	];
	for (const [method, end, body] of routes) {
		const {party} = await ok("POST", "/api/parties", {name: "Gone", ruleset: "2024"});
		const {note} = await ok("POST", `/api/parties/${party.id}/notes`, {title: "Note", text: "Text"});
		const url = `/api/parties/${party.id}${end(note)}`;
		const late = await req(method, url, body, {between: () => ok("DELETE", `/api/parties/${party.id}`)});
		assert.equal(late.status, 404, url);
		assert.equal(app.store.parties.get(party.id), null, url);
	}
});

test("a character that its player deletes while a body arrives stays deleted", async () => {
	const data = newCharacter({name: "Late"});
	const {character} = await ok("POST", "/api/characters", {data});
	const late = await req("PUT", `/api/characters/${character.id}`, {data, version: character.version}, {between: () => ok("DELETE", `/api/characters/${character.id}`)});
	assert.equal(late.status, 404);
	assert.equal(app.store.characters.get(character.id), null);
});

test("a cookie with an inherited name is only a cookie", async () => {
	assert.equal((await req("GET", "/api/session", undefined, {headers: {Cookie: `toString=1; constructor=2; ${cookie}`}})).status, 200);
});
