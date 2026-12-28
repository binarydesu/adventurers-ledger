// The service worker of the server edition (client/public/sw.js) with stand-ins for the browser: the storage can be full,
// and the network can be gone.
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";

const code = await fs.readFile(path.resolve(import.meta.dirname, "../../client/public/sw.js"), "utf8");
const ORIGIN = "https://ledger.example";

function worker () {
	const web = {online: true, page: "version 1"};
	const disk = {full: false, stores: new Map()};
	const listeners = {};
	const pathOf = key => new URL(key.url || key, ORIGIN).pathname;
	const store = name => {
		if (!disk.stores.has(name)) disk.stores.set(name, new Map());
		const rows = disk.stores.get(name);
		const put = async (key, res) => {
			if (disk.full) throw new DOMException("full", "QuotaExceededError");
			rows.set(pathOf(key), await res.text());
		};
		return {put, addAll: async keys => {
			for (const key of keys) await put(key, await load(key));
		}, match: async key => (rows.has(pathOf(key)) ? new Response(rows.get(pathOf(key))) : undefined), keys: async () => [...rows.keys()], delete: async key => rows.delete(pathOf(key))};
	};
	const load = async req => {
		if (!web.online) throw new TypeError("no network");
		return new Response(pathOf(req) === "/" ? web.page : `file ${pathOf(req)}`);
	};
	const caches = {
		open: async name => store(name), keys: async () => [...disk.stores.keys()], delete: async name => disk.stores.delete(name),
		match: async key => {
			for (const name of disk.stores.keys()) {
				const hit = await store(name).match(key);
				if (hit) return hit;
			}
			return undefined;
		},
	};
	vm.runInNewContext(code, {self: {addEventListener: (type, fn) => (listeners[type] = fn), location: {origin: ORIGIN}, skipWaiting () {}, clients: {claim () {}}}, caches, fetch: load, URL, Response});
	const send = async (type, event = {}) => {
		const waits = [];
		let answer = null;
		listeners[type]({...event, waitUntil: p => waits.push(p), respondWith: p => (answer = p)});
		const res = await answer;
		await Promise.all(waits); // a rejected one shows as an error of the worker
		return res;
	};
	const get = async (where, mode = "no-cors") => (await send("fetch", {request: {url: ORIGIN + where, method: "GET", mode}})).text();
	return {web, disk, send, get};
}

test("with full storage, a picture and a file of the app still come from the network", async () => {
	const {disk, send, get} = worker();
	await send("install");
	disk.full = true;
	assert.equal(await get("/api/img/tst/wolf.webp"), "file /api/img/tst/wolf.webp");
	assert.equal(await get("/assets/app.js"), "file /assets/app.js");
	disk.full = false;
	await get("/api/img/tst/wolf.webp");
	assert.ok([...disk.stores.values()].some(rows => rows.has("/api/img/tst/wolf.webp")), "with free storage it stays");
});

test("after an update, a start without a connection opens the new page", async () => {
	const {web, get, send} = worker();
	await send("install");
	web.online = false;
	assert.equal(await get("/", "navigate"), "version 1");
	Object.assign(web, {online: true, page: "version 2"});
	assert.equal(await get("/", "navigate"), "version 2");
	web.online = false;
	assert.equal(await get("/", "navigate"), "version 2");
	assert.equal(await get("/anything", "navigate"), "version 2");
});
