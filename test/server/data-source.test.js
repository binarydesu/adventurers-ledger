// The data source of the server: which address gets the credentials, and what a user reads when the data is not there.
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import {tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {loadConfig} from "../../server/config.js";
import {createServer} from "../../server/index.js";
import {DataLoader} from "../../server/data/loader.js";

/** A 5etools site that notes the headers of each request. */
async function site (dir) {
	const seen = [];
	const server = http.createServer(async (req, res) => {
		seen.push(req.headers);
		if (req.url.startsWith("/img/")) return res.writeHead(200, {"Content-Type": "image/png"}).end("x");
		const buf = await fs.readFile(path.join(dir, req.url)).catch(() => null);
		res.writeHead(buf ? 200 : 404, {"Content-Type": "application/json"}).end(buf || "");
	});
	await new Promise(done => server.listen(0, "127.0.0.1", done));
	return {url: `http://127.0.0.1:${server.address().port}/`, seen, close: () => server.close()};
}
const start = async dir => {
	const storageDir = await tempDir("ledger-ds-st-");
	const app = await createServer({...loadConfig({}), storageDir, cacheDir: path.join(storageDir, "cache"), staticDir: path.join(dir, "no-static"), port: 0, host: "127.0.0.1", logRequests: false}, {log: () => {}});
	const base = `http://127.0.0.1:${(await app.start()).port}`;
	const client = () => {
		let cookie = "";
		return async (method, url, body) => {
			const res = await fetch(base + url, {method, headers: {"X-Requested-With": "ledger", "Content-Type": "application/json", Cookie: cookie}, body: body === undefined ? undefined : JSON.stringify(body)});
			cookie = res.headers.get("set-cookie")?.split(";")[0] || cookie;
			return {status: res.status, data: await res.json().catch(() => null)};
		};
	};
	return {app, client};
};

test("only the site of the data gets the password and the extra headers", async () => {
	const dir = await writeFixtures(await tempDir("ledger-ds-fx-"));
	const [data, pictures] = [await site(dir), await site(dir)];
	const secret = {user: "reader", pass: "a password", headers: {"X-Api-Key": "a key"}};
	try {
		const same = new DataLoader({url: data.url, ...secret});
		await same.loadJson("class/index.json");
		await same.loadImage("races/TST/A.png");
		assert.equal(data.seen.length, 2);
		for (const h of data.seen) assert.ok(h.authorization && h["x-api-key"]);
		await new DataLoader({url: data.url, imgUrl: `${pictures.url}img/`, ...secret}).loadImage("races/TST/A.png");
		assert.deepEqual([pictures.seen[0].authorization, pictures.seen[0]["x-api-key"]], [undefined, undefined]);
		assert.match(pictures.seen[0]["user-agent"], /^AdventurersLedger/);
	} finally {
		data.close();
		pictures.close();
	}
});

test("a stored password stays with its site", async () => {
	const dir = await writeFixtures(await tempDir("ledger-ds-fx-"));
	const [one, two] = [await site(dir), await site(dir)];
	const {app, client} = await start(dir);
	const admin = client();
	try {
		await admin("POST", "/api/setup", {username: "admin", password: "correct horse battery"});
		const set = url => admin("PUT", "/api/admin/datasource", {mode: "url", url, user: "reader"});
		assert.equal((await admin("PUT", "/api/admin/datasource", {mode: "url", url: one.url, user: "reader", pass: "a password"})).status, 200);
		assert.equal((await set(one.url)).status, 200);
		assert.equal(app.store.settings.data.dataSource.pass, "a password", "an empty field keeps it for the same site");
		assert.equal((await set(two.url)).status, 200);
		assert.equal(app.store.settings.data.dataSource.pass, null);
		const sent = two.seen.map(h => Buffer.from((h.authorization || "").split(" ")[1] || "", "base64").toString());
		assert.ok(two.seen.length && sent.every(x => !x.includes("a password")));
	} finally {
		await app.stop();
		one.close();
		two.close();
	}
});

test("without data, only an admin reads why", async () => {
	const dir = await tempDir("ledger-ds-empty-");
	process.env.FIVETOOLS_DIR = dir;
	const {app, client} = await start(dir);
	const [admin, user] = [client(), client()];
	try {
		await admin("POST", "/api/setup", {username: "admin", password: "correct horse battery"});
		await admin("PUT", "/api/admin/settings", {registration: "open"});
		await user("POST", "/api/register", {username: "alice", password: "alice has a password"});
		for (let i = 0; i < 200 && !app.data.status.error; i++) await new Promise(done => setTimeout(done, 50));
		const [a, u] = [await admin("GET", "/api/data/compendium"), await user("GET", "/api/data/compendium")];
		assert.deepEqual([a.status, u.status], [503, 503]);
		assert.ok(a.data.message.includes(dir));
		assert.match(u.data.message, /An admin sees the reason/);
		assert.ok(!u.data.message.includes(dir));
	} finally {
		delete process.env.FIVETOOLS_DIR;
		await app.stop();
	}
});

test("a registration code that is too short does not count", () => {
	const short = loadConfig({REGISTRATION: "code", REGISTRATION_CODE: "1234567"});
	assert.equal(short.registrationCode, null);
	assert.match(short.warnings[0], /REGISTRATION_CODE/);
	assert.ok(!short.warnings[0].includes("1234567"));
	const long = loadConfig({REGISTRATION: "code", REGISTRATION_CODE: "12345678"});
	assert.deepEqual([long.registrationCode, long.warnings], ["12345678", []]);
});
