// Links to the operator's 5etools website: where the address comes from, who gets it, and who may set it.
import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {loadConfig} from "../../server/config.js";
import {createServer} from "../../server/index.js";
import {websiteOfSource, cleanWebsiteUrl} from "../../server/website.js";

const url = location => ({mode: "url", location});

test("a data source at a web address is also the website, except where there is none", () => {
	assert.equal(websiteOfSource(url("https://5e.example.org/")), "https://5e.example.org/");
	assert.equal(websiteOfSource(url("http://192.168.0.10:5050/tools/")), "http://192.168.0.10:5050/tools/");
	for (const none of [
		"https://raw.githubusercontent.com/someone/data/main/",
		"https://github.com/someone/data/",
		"https://cdn.jsdelivr.net/gh/someone/data/",
		// Only the server reaches these: a link would not open for a player.
		"http://localhost:5050/",
		"http://127.0.0.1:5050/",
		"http://[::1]:5050/",
		"http://fivetools/",
	]) assert.equal(websiteOfSource(url(none)), null, none);
	assert.equal(websiteOfSource({mode: "dir", location: "/data"}), null);
	assert.equal(websiteOfSource(null), null);
});

test("a typed website address loses user name, password, query and fragment; other schemes are refused", () => {
	assert.equal(cleanWebsiteUrl("https://someone:secret@5e.example.org/tools?x=1#y"), "https://5e.example.org/tools");
	assert.equal(cleanWebsiteUrl("  "), "");
	for (const bad of ["javascript:alert(1)", "ftp://5e.example.org/", "5e.example.org", `https://example.org/${"a".repeat(500)}`, 7]) assert.equal(cleanWebsiteUrl(bad), null, String(bad));
});

let app;
let base;

class Client {
	constructor () {
		this.cookie = null;
	}

	async req (method, p, body) {
		const h = {"X-Requested-With": "ledger"};
		if (body !== undefined) h["Content-Type"] = "application/json";
		if (this.cookie) h.Cookie = this.cookie;
		const res = await fetch(base + p, {method, headers: h, body: body === undefined ? undefined : JSON.stringify(body)});
		const sc = res.headers.get("set-cookie");
		if (sc) this.cookie = sc.split(";")[0];
		return {status: res.status, data: await res.json().catch(() => null)};
	}
}

const admin = new Client();
const player = new Client();
const guest = new Client();

before(async () => {
	const fx = await writeFixtures(await tempDir("ledger-web-fx-"));
	process.env.FIVETOOLS_DIR = fx;
	const cfg = {...loadConfig({}), storageDir: await tempDir("ledger-web-st-"), staticDir: path.join(fx, "no-static"), port: 0, host: "127.0.0.1", logRequests: false};
	cfg.cacheDir = path.join(cfg.storageDir, "cache");
	app = await createServer(cfg, {log: () => {}});
	const addr = await app.start();
	base = `http://127.0.0.1:${addr.port}`;
	assert.equal((await admin.req("POST", "/api/setup", {username: "gamemaster", password: "correct horse battery"})).status, 201);
	const created = await admin.req("POST", "/api/admin/users", {username: "pia"});
	await player.req("POST", "/api/login", {username: "pia", password: created.data.tempPassword});
	assert.equal((await player.req("POST", "/api/account/password", {current: created.data.tempPassword, next: "pia has a long passphrase"})).status, 200);
});

after(async () => {
	await app.stop();
	delete process.env.FIVETOOLS_DIR;
});

const link = async client => (await client.req("GET", "/api/session")).data.fivetoolsUrl ?? null;

test("only an admin sets the website, and only signed-in users get its address", async () => {
	assert.equal(await link(admin), null, "a folder has no website");
	assert.equal((await player.req("PUT", "/api/admin/website", {url: "https://5e.example.org/", links: true})).status, 403);
	assert.equal((await admin.req("PUT", "/api/admin/website", {url: "javascript:alert(1)", links: true})).status, 400);
	assert.equal((await admin.req("PUT", "/api/admin/website", {url: "https://5e.example.org/", links: "yes"})).status, 400);
	const saved = await admin.req("PUT", "/api/admin/website", {url: "https://a:b@5e.example.org/", links: true});
	assert.equal(saved.status, 200, JSON.stringify(saved.data));
	assert.deepEqual(saved.data.website, {url: "https://5e.example.org/", links: true, automatic: null, fixed: null});
	assert.equal(await link(admin), "https://5e.example.org/");
	assert.equal(await link(player), "https://5e.example.org/");
	assert.equal(await link(guest), null, "a visitor who is not signed in learns no address");
	await admin.req("PUT", "/api/admin/website", {url: "https://5e.example.org/", links: false});
	assert.equal(await link(player), null, "links switched off");
	assert.deepEqual((await admin.req("GET", "/api/admin/datasource")).data.website, {url: "https://5e.example.org/", links: false, automatic: null, fixed: null});
});

test("the removal of one homebrew file is in the audit log", async () => {
	const json = JSON.stringify({_meta: {sources: [{json: "AuditBrew", abbreviation: "AB", full: "Audit Brew"}]}, feat: [{name: "Audit Feat", source: "AuditBrew", entries: ["x"]}]});
	const up = await admin.req("POST", "/api/homebrew", {json, name: "Audit Brew"});
	assert.equal(up.status, 201, JSON.stringify(up.data));
	const lines = [];
	const real = console.log;
	console.log = line => lines.push(String(line));
	try {
		assert.equal((await admin.req("DELETE", `/api/homebrew/${up.data.homebrew.id}`)).status, 200);
	} finally {
		console.log = real;
	}
	assert.ok(lines.includes("[audit] homebrew \"Audit Brew\" removed by \"gamemaster\""), lines.join("\n"));
});
