// The finished rules data that the hosted edition keeps for the next start: when it counts, and when it does not.
import {test} from "node:test";
import assert from "node:assert/strict";
import {buildCompendium} from "../../server/data/compendium.js";
import {BuiltData, CHECK_EVERY, TRY_AGAIN, VERSIONS_FILE, markOf, pack, sameMark, unpack} from "../../client/src/backend/static/built-data.js";
import {BIG, FetchLoader, monsterSources} from "../../client/src/backend/static/fetch-loader.js";
import {packText} from "../../client/src/backend/static/zip.js";
import {fixtureFiles} from "../fixtures/make-fixtures.mjs";

/** A source, a store and the data build of the worker. `site.start()` is a new start of the app, one day later. */
function makeSite ({headers = () => ({}), stamp = "app|source|"} = {}) {
	const site = {
		files: Object.fromEntries(Object.entries(fixtureFiles()).map(([name, data]) => [name, JSON.stringify(data)])),
		stamp, rows: new Map(), asked: [], builds: [], news: 0, full: false, online: true, time: Date.now(), busy: false,
	};
	const fetchFile = async (url, {method = "GET"} = {}) => {
		if (!site.online) throw new TypeError("Failed to fetch");
		const name = new URL(url).pathname.slice(1);
		site.asked.push(`${method} ${name}`);
		if (site.busy) return new Response("", {status: 429});
		const text = site.files[name];
		if (text === "HTTP 500") return new Response("", {status: 500});
		return text === undefined ? new Response("", {status: 404}) : new Response(method === "HEAD" ? "" : text, {headers: headers(name, text)});
	};
	site.build = async (part, fresh = false) => {
		site.builds.push(part);
		const loader = new FetchLoader("https://site.example/", {skip: part === "bundle" ? BIG : [], fresh, fetchFile});
		const {bundle, monsterIndex, monsterStats, monsterList, gameTables, imageUrls} = await buildCompendium(loader, [], () => {}, {monsterSources: part === "bundle" ? await monsterSources(loader) : []});
		const marks = [...loader.marks, [VERSIONS_FILE, await loader.look(VERSIONS_FILE)]];
		const result = part === "bundle" ? {bundle, imageUrls, content: {files: 0, blocked: 0, problems: []}} : {monsterIndex, monsterStats: new Map(monsterStats.map(m => [m.k, m])), monsterList: {json: monsterList.json}, gameTables: {json: gameTables.json}, imageUrls};
		return {result, built: loader.whole ? {packed: await pack(result), marks} : null};
	};
	site.db = {
		read: async part => structuredClone(site.rows.get(part)),
		save: async (rows, dropped) => {
			if (site.full) throw new Error("QuotaExceededError");
			for (const part of dropped) site.rows.delete(part);
			for (const row of rows) site.rows.set(row.part, structuredClone(row));
		},
		clear: async () => site.rows.clear(),
	};
	site.start = ({look = true, after = CHECK_EVERY} = {}) => {
		site.time += after;
		const loader = new FetchLoader("https://site.example/", {fetchFile});
		site.asked.length = site.builds.length = 0;
		return new BuiltData({
			stamp: async () => site.stamp, db: site.db,
			build: async part => (await site.build(part, true)).built || Promise.reject(new Error("A file did not load")),
			look: look ? name => loader.look(name) : null,
			onNew: () => site.news++, now: () => site.time,
		});
	};
	/** What the app does with a part: read it, or build and keep it. */
	site.load = async (kept, part) => {
		const old = await kept.read(part);
		if (old) return old;
		const {result, built} = await site.build(part);
		if (built) await kept.keep(part, built);
		return result;
	};
	return site;
}
const byLength = (name, text) => ({"Content-Length": String(text.length)});
const addFeat = (site, name) => {
	const feats = JSON.parse(site.files["feats.json"]);
	feats.feat.push({name, source: "TST", entries: ["A test."]});
	site.files["feats.json"] = JSON.stringify(feats);
};
const featNames = data => data.bundle.feat.map(f => f.name);

test("the second start has the same data as the first, without a build and without a connection", async () => {
	const site = makeSite();
	const first = site.start();
	const [bundle, monsters] = [await site.load(first, "bundle"), await site.load(first, "monsters")];
	site.online = false;
	const second = site.start();
	const kept = [await second.read("bundle"), await second.read("monsters")];
	delete bundle.bundle.meta.builtAt;
	assert.deepEqual(kept[0], JSON.parse(JSON.stringify(bundle)));
	assert.deepEqual([...kept[1].monsterStats.keys()], [...monsters.monsterStats.keys()]);
	assert.equal(kept[1].monsterList.json, monsters.monsterList.json);
	await Promise.all([second.check("bundle"), second.check("monsters")]);
	assert.deepEqual([site.builds, site.news], [[], 0]);
});

test("another source, other homebrew or another version of the app never gets the old data", async () => {
	const site = makeSite();
	await site.load(site.start(), "bundle");
	site.stamp = "app|other|";
	assert.equal(await site.start().read("bundle"), null);
	// Another tab chose other data while this one was still building.
	site.stamp = "app|source|";
	const late = site.start();
	await late.read("bundle");
	site.stamp = "app|new|";
	const before = structuredClone(site.rows.get("bundle"));
	await late.keep("bundle", (await site.build("bundle")).built);
	addFeat(site, "Late Feat");
	await late.check("bundle");
	assert.deepEqual([site.rows.get("bundle"), site.news], [before, 0]);
});

test("the monsters count only together with their bundle", async () => {
	const site = makeSite();
	const first = site.start();
	await site.load(first, "bundle");
	await site.load(first, "monsters");
	const row = site.rows.get("monsters");
	const second = site.start();
	assert.equal(await second.read("monsters"), null, "not before the bundle");
	await second.read("bundle");
	assert.ok(await second.read("monsters"));
	site.rows.set("monsters", {...row, bundle: "another"});
	assert.equal(await second.read("monsters"), null);
	// The bundle is not in the storage, so the monsters stay out too.
	site.rows.clear();
	await second.keep("monsters", (await site.build("monsters")).built);
	assert.equal(site.rows.size, 0);
});

test("new data of the source: the open page keeps its data, and the next start has the new one", async () => {
	const site = makeSite({headers: byLength});
	const first = site.start();
	await site.load(first, "bundle");
	await site.load(first, "monsters");
	const second = site.start();
	await second.read("bundle");
	await second.check("bundle");
	assert.deepEqual([site.builds, site.news], [[], 0], "nothing is new");
	assert.ok(site.asked.length && site.asked.every(a => a.startsWith("HEAD ")), "the check loads no file");

	addFeat(site, "New Feat");
	const third = site.start();
	assert.ok(!featNames(await third.read("bundle")).includes("New Feat"));
	await third.check("bundle");
	assert.deepEqual([site.builds, site.news], [["bundle", "monsters"], 1]);
	assert.ok(await third.read("monsters"), "the open page can still get the monsters");

	site.online = false;
	const fourth = site.start();
	assert.ok(featNames(await fourth.read("bundle")).includes("New Feat"));
	assert.ok(await fourth.read("monsters"));
});

test("new monsters: only the files of the bestiary are asked, and the bundle stays", async () => {
	const site = makeSite({headers: byLength});
	const first = site.start();
	await site.load(first, "bundle");
	await site.load(first, "monsters");
	const bundle = site.rows.get("bundle").id;
	const file = Object.keys(site.files).find(f => /^bestiary\/bestiary-/.test(f));
	const data = JSON.parse(site.files[file]);
	data.monster.push({...data.monster[0], name: "New Mock Beast"});
	site.files[file] = JSON.stringify(data);
	const second = site.start();
	await second.read("bundle");
	await second.read("monsters");
	await second.check("monsters");
	assert.ok(!site.asked.includes("HEAD feats.json"));
	assert.deepEqual([site.builds, site.news, site.rows.get("bundle").id], [["monsters"], 1, bundle]);
	const third = site.start();
	await third.read("bundle");
	assert.ok((await third.read("monsters")).monsterIndex.some(m => m.name === "New Mock Beast"));
});

test("a host that says nothing about its files: the app builds in the background, and says something only for other data", async () => {
	const site = makeSite();
	await site.load(site.start(), "bundle");
	const second = site.start();
	await second.read("bundle");
	await second.check("bundle");
	assert.deepEqual([site.builds, site.news], [["bundle"], 0]);
	addFeat(site, "New Feat");
	site.time += CHECK_EVERY;
	await second.check("bundle");
	assert.equal(site.news, 1);
});

test("a new version of 5etools changes the list of the versions, also when a file has the same length", async () => {
	const site = makeSite({headers: byLength});
	site.files[VERSIONS_FILE] = "[1]";
	await site.load(site.start(), "bundle");
	site.files["feats.json"] = site.files["feats.json"].replace(/"name":"[^"]/, "\"name\":\"X");
	site.files[VERSIONS_FILE] = "[1, 2]";
	const second = site.start();
	await second.read("bundle");
	await second.check("bundle");
	assert.equal(site.news, 1);
});

test("the marks of a file", () => {
	const mark = (headers, status = 200) => markOf(new Response(null, {status, headers}));
	assert.equal(sameMark(mark({ETag: "W/\"a\""}), mark({ETag: "\"a\""})), true);
	assert.equal(sameMark(mark({ETag: "\"a\"", "Content-Length": "5"}), mark({ETag: "\"b\"", "Content-Length": "5"})), false);
	assert.equal(sameMark(mark({"Last-Modified": "x"}), mark({"Last-Modified": "x", "Content-Length": "7"})), true);
	assert.equal(sameMark(mark({"Last-Modified": "x", "Content-Length": "5"}), mark({"Last-Modified": "x", "Content-Length": "7"})), false);
	assert.equal(sameMark(mark({"Content-Length": "5"}), mark({"Last-Modified": "x"})), null);
	assert.equal(sameMark(mark({}, 404), mark({}, 404)), true);
	assert.equal(sameMark(mark({}, 404), mark({})), false);
});

test("without the storage, or with a full one, the app builds the data at each start", async () => {
	const site = makeSite({headers: byLength});
	site.full = true;
	await site.load(site.start(), "bundle");
	assert.equal(site.rows.size, 0);
	// The storage gets full later: the old data must not stay for good.
	site.full = false;
	await site.load(site.start(), "bundle");
	addFeat(site, "New Feat");
	const second = site.start();
	await second.read("bundle");
	site.full = true;
	await second.check("bundle");
	assert.deepEqual([site.rows.size, site.news], [0, 1]);
	site.db.read = site.db.save = async () => {
		throw new Error("no storage");
	};
	assert.ok((await site.load(site.start(), "bundle")).bundle);
	const none = new BuiltData({stamp: async () => {
		throw new Error("no storage");
	}, db: site.db, build: site.build, look: null, onNew: () => {}});
	assert.equal(await none.read("bundle"), null);
	await none.keep("bundle", {packed: {}, marks: []});
});

test("data with a file that did not load is not kept, and does not take the place of the old one", async () => {
	const site = makeSite({headers: byLength});
	const file = Object.keys(site.files).find(f => /^bestiary\/bestiary-/.test(f));
	const good = site.files[file];
	site.files[file] = "HTTP 500";
	assert.equal((await site.build("monsters")).built, null);
	site.files[file] = good;
	const first = site.start();
	await site.load(first, "bundle");
	await site.load(first, "monsters");
	site.files[file] = "HTTP 500";
	const second = site.start();
	await second.read("bundle");
	assert.ok(await second.read("monsters"));
	await second.check("monsters");
	assert.equal(site.news, 0);
	assert.ok(await second.read("monsters"));
});

test("a ZIP file does not change, so there is no check", async () => {
	const site = makeSite();
	await site.load(site.start(), "bundle");
	const second = site.start({look: false});
	await second.read("bundle");
	await second.check("bundle");
	assert.deepEqual([site.asked, site.builds], [[], []]);
});

test("stored data is untrusted: another form counts as no data", async () => {
	const site = makeSite();
	await site.load(site.start(), "bundle");
	const row = site.rows.get("bundle");
	const deep = `${"[".repeat(500)}${"]".repeat(500)}`;
	const {bundle} = await unpack("bundle", row);
	for (const text of ["", "null", "{}", "{\"bundle\":{\"meta\":{}},\"imageUrls\":[]}", deep, JSON.stringify({bundle: {...bundle, class: {}}, imageUrls: [], content: {problems: []}}), JSON.stringify({bundle, imageUrls: [[1, 2]], content: {problems: []}})]) {
		site.rows.set("bundle", {...row, ...await packText(text)});
		assert.equal(await site.start().read("bundle"), null, text.slice(0, 60));
	}
	for (const change of [{bytes: "text"}, {size: 5}, {size: 1e12}, {bytes: row.bytes.slice(0, 50)}]) {
		site.rows.set("bundle", {...row, ...change});
		assert.equal(await site.start().read("bundle"), null, Object.keys(change)[0]);
	}
	const text = JSON.stringify({bundle, imageUrls: [], content: {problems: []}}).replace("{", "{\"__proto__\":{\"evil\":1},");
	site.rows.set("bundle", {...row, ...await packText(text)});
	const data = await site.start().read("bundle");
	assert.ok(data.bundle);
	assert.equal(data.evil, undefined);
	assert.ok(!Object.hasOwn(data, "__proto__"));
});

test("the check comes once a day, however often the app starts", async () => {
	const site = makeSite({headers: byLength});
	const first = site.start();
	await site.load(first, "bundle");
	await site.load(first, "monsters");
	const looks = async after => {
		const kept = site.start({after});
		await kept.read("bundle");
		await kept.read("monsters");
		await Promise.all([kept.check("bundle"), kept.check("monsters")]);
		return site.asked.length;
	};
	assert.equal(await looks(1000), 0, "the first start has just loaded the files");
	assert.equal(await looks(CHECK_EVERY - 2000), 0);
	assert.ok(await looks(1000) > 10);
	assert.equal(await looks(CHECK_EVERY / 2), 0);
	assert.ok(await looks(CHECK_EVERY / 2) > 10);
	assert.ok(await looks(-9 * CHECK_EVERY) > 10, "the clock was wrong before");
	assert.deepEqual([site.builds, site.news], [[], 0]);
});

test("a busy host: the check stops, loads no file, and comes again after one hour", async () => {
	const site = makeSite({headers: byLength});
	await site.load(site.start(), "bundle");
	const next = async after => {
		const kept = site.start({after});
		await kept.read("bundle");
		await kept.check("bundle");
		return site.asked;
	};
	site.busy = true;
	const asked = await next(CHECK_EVERY);
	assert.ok(asked.length <= 8 && asked.every(a => a.startsWith("HEAD ")), `${asked.length} requests`);
	assert.deepEqual([site.builds, site.news], [[], 0]);
	assert.equal((await next(TRY_AGAIN / 2)).length, 0);
	site.busy = false;
	addFeat(site, "New Feat");
	await next(TRY_AGAIN / 2);
	assert.equal(site.news, 1);
});

test("a host that gets busy during the build in the background gets no more questions", async () => {
	const site = makeSite({headers: byLength});
	await site.load(site.start(), "bundle");
	for (const name of Object.keys(site.files)) site.files[name] = "HTTP 500";
	site.asked.length = 0;
	const {built} = await site.build("bundle", true).catch(() => ({built: null}));
	assert.equal(built, null);
	assert.ok(site.asked.filter(a => a.startsWith("GET ")).length < 20, `${site.asked.length} requests`);
	assert.ok(featNames(await site.start().read("bundle")).length, "the old data stays");
});
