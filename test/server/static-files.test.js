// The files of the client, and the answers of the server to addresses that no route has.
import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {tempDir} from "../helpers/helpers.mjs";
import {loadConfig} from "../../server/config.js";
import {createServer} from "../../server/index.js";

let app;
let empty;
const logs = [];

async function serverFor (staticDir) {
	const storageDir = await tempDir("ledger-static-st-");
	const cfg = {...loadConfig({}), storageDir, cacheDir: path.join(storageDir, "cache"), staticDir, port: 0, host: "127.0.0.1", logRequests: true};
	const server = await createServer(cfg, {log: line => logs.push(line)});
	const {port} = await server.start();
	return {stop: () => server.stop(), port};
}

/** The path goes out as it is here. `fetch` would clean it. */
const ask = ({port}, target, method = "GET", headers = {}) => new Promise((resolve, reject) => {
	http.request({host: "127.0.0.1", port, path: target, method, headers}, res => {
		const chunks = [];
		res.on("data", c => chunks.push(c));
		res.on("end", () => resolve({status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString()}));
	}).on("error", reject).end();
});

before(async () => {
	const root = path.join(await tempDir("ledger-static-"), "dist");
	await fs.mkdir(path.join(root, "assets"), {recursive: true});
	const files = {"index.html": "<p>app</p>", "sw.js": "worker", "a b.TXT": "text", "data.bin": "x", "assets/a.js": "code", "../secret.txt": "no", "../dist-old.txt": "no"};
	for (const [name, content] of Object.entries(files)) await fs.writeFile(path.join(root, name), content);
	app = await serverFor(root);
	empty = await serverFor(path.join(root, "nothing"));
});

after(async () => {
	await app.stop();
	await empty.stop();
});

test("a file has its type and its cache rule, and a page of the app gives index.html", async () => {
	const table = [
		["/", "text/html; charset=utf-8", "no-cache", "<p>app</p>"],
		["/party/1", "text/html; charset=utf-8", "no-cache", "<p>app</p>"],
		["/assets", "text/html; charset=utf-8", "no-cache", "<p>app</p>"],
		["/a%20b.TXT?x=1", "text/plain; charset=utf-8", "no-cache", "text"],
		["/data.bin", "application/octet-stream", "no-cache", "x"],
		["/sw.js", "text/javascript; charset=utf-8", "no-cache", "worker"],
		["/assets/a.js", "text/javascript; charset=utf-8", "public, max-age=31536000, immutable", "code"],
	];
	for (const [target, type, cache, body] of table) {
		const res = await ask(app, target);
		assert.deepEqual([res.status, res.headers["content-type"], res.headers["cache-control"], res.body], [200, type, cache, body], target);
		assert.equal(res.headers["content-length"], String(body.length));
		assert.equal(res.headers["service-worker-allowed"], target === "/sw.js" ? "/" : undefined);
		const head = await ask(app, target, "HEAD");
		assert.deepEqual([head.status, head.headers["content-length"], head.body], [200, String(body.length), ""], target);
	}
});

test("no address leaves the folder of the client", async () => {
	const table = [
		["/assets/none", 404, "Not found"], ["/none.js", 404, "Not found"], ["/%2e%2e/secret.txt", 404, "Not found"],
		["/..%2fsecret.txt", 403, ""], ["/..%2fdist-old.txt", 403, ""], ["/assets/..%2f..%2fsecret.txt", 403, ""],
		["/%00", 400, ""], ["/a%2", 400, ""], ["http://", 400, ""],
	];
	for (const [target, status, body] of table) {
		const res = await ask(app, target);
		assert.deepEqual([res.status, res.body], [status, body], target);
		assert.ok(res.headers["content-security-policy"], target);
	}
	const none = await ask(empty, "/");
	assert.deepEqual([none.status, none.body], [404, "Client not built. Run: npm run build"]);
});

test("an address without a route and a wrong method have an error of the API", async () => {
	const own = {"X-Requested-With": "ledger"};
	const table = [
		["/", "POST", 405, "method_not_allowed"], ["/api/nothing", "GET", 404, "not_found"],
		["/api/session", "DELETE", 405, "method_not_allowed"], ["/api/admin/users", "GET", 401, "unauthenticated"],
	];
	for (const [target, method, status, code] of table) {
		const res = await ask(app, target, method, own);
		assert.deepEqual([res.status, JSON.parse(res.body).error], [status, code], `${method} ${target}`);
	}
});

test("the log has a line for each request, but not for assets, live streams and the health check", async () => {
	logs.length = 0;
	for (const target of ["/assets/a.js", "/api/health", "/api/parties/1/events", "/party/1"]) await ask(app, target);
	// The client can have the whole answer before the server writes the line.
	for (let i = 0; i < 100 && !logs.length; ++i) await sleep(20);
	assert.deepEqual(logs.map(line => line.replace(/\d+ms$/, "ms")), ["GET /party/1 200 ms"]);
	// These answers are complete before the code after them runs.
	logs.length = 0;
	for (const target of ["/%00", "/..%2fsecret.txt", "/api/nothing"]) await ask(app, target);
	for (let i = 0; i < 100 && logs.length < 3; ++i) await sleep(20);
	assert.deepEqual(logs.map(line => line.replace(/\d+ms$/, "ms")), ["GET /%00 400 ms", "GET /..%2fsecret.txt 403 ms", "GET /api/nothing 404 ms"]);
});
