// The hosted edition: the choice of the data source, the reader for ZIP files, and the data build from a ZIP file.
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {openAsBlob} from "node:fs";
import os from "node:os";
import path from "node:path";
import {buildCompendium} from "../../server/data/compendium.js";
import {STORED_BASE, dataOfZip} from "../../client/src/backend/static/data-files.js";
import {FetchLoader} from "../../client/src/backend/static/fetch-loader.js";
import {addBrewFrom, brewAddress, chooseAddress, cleanAddress, currentChoice, loginFor, readSource, sharing} from "../../client/src/backend/static/hosted-source.js";
import {checkBrews} from "../../client/src/backend/static/site-content.js";
import {ZipError, listZip, takeFile, unpackText} from "../../client/src/backend/static/zip.js";
import {writeZip} from "../../scripts/zip.mjs";
import {fixtureFiles} from "../fixtures/make-fixtures.mjs";

/** A ZIP file as a Blob. `files` is {path: text}. */
async function zipOf (t, files, folder = "") {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ledger-zip-"));
	t.after(() => fs.rm(dir, {recursive: true, force: true}));
	const file = path.join(dir, "test.zip");
	await writeZip(file, folder, [], Object.entries(files));
	return openAsBlob(file);
}
const DATA = Object.fromEntries(Object.entries(fixtureFiles()).map(([name, data]) => [`data/${name}`, JSON.stringify(data)]));
const code = expected => e => e.code === expected;
const damaged = async (blob, change) => {
	const bytes = Buffer.from(await blob.arrayBuffer());
	return new Blob([change(bytes) || bytes]);
};

test("a ZIP file of a 5etools copy gives the same rules data as the address", async t => {
	const blob = await zipOf(t, {...DATA, "index.html": "<html>", "data/adventure/adventure-x.json": "{}", "data/../../evil.json": "{}", "img/a.png": "x"}, "5etools-src-main");
	const files = new Map((await dataOfZip(blob)).map(f => [f.name, f]));
	assert.ok(files.has("class/index.json"));
	assert.ok([...files.keys()].every(name => `data/${name}` in DATA), "only the files that the data build reads");

	const fromZip = new FetchLoader(STORED_BASE, {fetchFile: async url => {
		const f = files.get(new URL(url).pathname.slice(1));
		return f ? {ok: true, status: 200, text: () => unpackText(f)} : {ok: false, status: 404};
	}});
	const fromAddress = new FetchLoader("https://site.example/data/", {fetchFile: async url => {
		const text = DATA[new URL(url).pathname.slice(1)];
		return text === undefined ? new Response("", {status: 404}) : new Response(text);
	}});
	const [a, b] = [await buildCompendium(fromZip), await buildCompendium(fromAddress)];
	for (const {bundle} of [a, b]) delete bundle.meta.builtAt;
	assert.ok(a.bundle.classes?.length || a.bundle.class?.length);
	assert.deepEqual(a.bundle, b.bundle);
	assert.deepEqual(a.monsterIndex, b.monsterIndex);
});

test("the ZIP file can have the site without a folder, or only the data", async t => {
	const index = "{\"fighter\":\"class-fighter.json\"}";
	for (const [name, folder] of [["data/class/index.json", ""], ["class/index.json", ""], ["class/index.json", "data"], ["data/class/index.json", "a/b"]]) {
		const files = await dataOfZip(await zipOf(t, {[name]: index}, folder));
		assert.deepEqual(files.map(f => f.name), ["class/index.json"]);
		assert.equal(await unpackText(files[0]), index);
	}
	// The copy nearest to the top counts.
	const two = await dataOfZip(await zipOf(t, {"old/deep/data/class/index.json": "{}", "data/class/index.json": index}));
	assert.equal(await unpackText(two[0]), index);
	await assert.rejects(dataOfZip(await zipOf(t, {"readme.txt": "Hello", "xclass/index.json": "{}"})), code("zipEmpty"));
});

test("a file that is no ZIP file, or a damaged one, gives an error", async t => {
	await assert.rejects(listZip(new Blob([])), ZipError);
	await assert.rejects(listZip(new Blob(["This is a text. ".repeat(20)])), ZipError);
	const text = "Hello ".repeat(500);
	const blob = await zipOf(t, {"a.txt": text});
	const [entry] = await listZip(blob);
	assert.equal(await unpackText(await takeFile(blob, entry)), text);
	await assert.rejects(listZip(blob.slice(100)), ZipError); // the start is missing
	await assert.rejects(takeFile(blob, {...entry, offset: 5}), ZipError);
	await assert.rejects(takeFile(blob, {...entry, offset: 2 ** 40}), ZipError);
	await assert.rejects(takeFile(blob, {...entry, method: 14}), /compression/);
	await assert.rejects(takeFile(blob, {...entry, size: 2 ** 31}), /too large/);
	// A file that unpacks to more than the ZIP says stops early.
	await assert.rejects(unpackText({...await takeFile(blob, entry), size: 10}), ZipError);
	await assert.rejects(unpackText({...await takeFile(blob, entry), size: text.length + 1}), ZipError);
	const locked = await damaged(blob, b => void b.writeUInt16LE(1, b.indexOf(Buffer.from([0x50, 0x4b, 1, 2])) + 8));
	await assert.rejects(takeFile(locked, (await listZip(locked))[0]), /password/);
});

test("a ZIP file with the large numbers of ZIP64", async t => {
	const blob = await zipOf(t, {"a.txt": "Hello ".repeat(500)});
	const bytes = Buffer.from(await blob.arrayBuffer());
	const at = bytes.indexOf(Buffer.from([0x50, 0x4b, 1, 2]));
	const [plain] = await listZip(blob);
	const entry = Buffer.from(bytes.subarray(at, at + 46 + 5));
	for (const pos of [20, 24, 42]) entry.writeUInt32LE(0xffffffff, pos);
	const extra = Buffer.alloc(4 + 4 + 24);
	extra.writeUInt16LE(0x5455, 0); // an extra field of another kind comes first
	extra.writeUInt16LE(0, 2);
	extra.writeUInt16LE(1, 4);
	extra.writeUInt16LE(24, 6);
	[plain.size, plain.packed, plain.offset].forEach((n, i) => extra.writeBigUInt64LE(BigInt(n), 8 + i * 8));
	entry.writeUInt16LE(extra.length, 30);
	const list = Buffer.concat([entry, extra]);
	const end64 = Buffer.alloc(56);
	end64.writeUInt32LE(0x06064b50, 0);
	end64.writeBigUInt64LE(BigInt(list.length), 40);
	end64.writeBigUInt64LE(BigInt(at), 48);
	const locator = Buffer.alloc(20);
	locator.writeUInt32LE(0x07064b50, 0);
	locator.writeBigUInt64LE(BigInt(at + list.length), 8);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt32LE(0xffffffff, 12);
	end.writeUInt32LE(0xffffffff, 16);
	const large = new Blob([bytes.subarray(0, at), list, end64, locator, end]);
	assert.deepEqual(await listZip(large), [plain]);
	assert.equal(await unpackText(await takeFile(large, plain)), "Hello ".repeat(500));
});

test("the address of a 5etools copy, as people type it", () => {
	const clean = text => cleanAddress(text, {secure: true});
	assert.equal(clean(" https://5e.example "), "https://5e.example/");
	assert.equal(clean("https://5e.example/tools/index.html?x=1#abc"), "https://5e.example/tools/");
	assert.equal(clean("https://5e.example/tools//"), "https://5e.example/tools/");
	assert.equal(clean("http://localhost:8080/5e"), "http://localhost:8080/5e/");
	assert.equal(clean("http://127.0.0.1/"), "http://127.0.0.1/");
	assert.equal(cleanAddress("http://nas.example/", {secure: false}), "http://nas.example/");
	const files = "https://raw.githubusercontent.com/me/my.copy";
	for (const text of ["https://github.com/me/my.copy", "https://www.github.com/me/my.copy/", "https://github.com/me/my.copy.git", "https://github.com/me/my.copy?tab=readme#start"]) assert.equal(clean(text), `${files}/HEAD/`, text);
	assert.equal(clean("https://github.com/me/my.copy/tree/main"), `${files}/main/`);
	assert.equal(clean("https://github.com/me/my.copy/tree/v1.2/site/"), `${files}/v1.2/site/`);
	assert.equal(clean("https://github.com/me/my.copy/blob/main/index.html"), `${files}/main/`);
	assert.equal(clean(`${files}/main`), `${files}/main/`);
	for (const text of ["https://github.com/me/", "https://github.com.example/me/copy/", "https://mygithub.com/me/copy/"]) assert.equal(clean(text), text);
	for (const text of ["", "5e.example", "ftp://5e.example/", "javascript:alert(1)", "file:///C:/5etools/"]) assert.throws(() => clean(text), code("address"), text);
	assert.throws(() => clean("https://user:secret@5e.example/"), code("password"));
	for (const text of ["http://nas.example/", "http://127.evil.example/", "http://localhost.example/"]) assert.throws(() => clean(text), code("https"), text);
});

test("the part of a homebrew file that the browser keeps gives the same homebrew again", () => {
	const text = JSON.stringify({
		_meta: {sources: [{json: "HBX", full: "Test Brew", abbreviation: "HB", authors: ["A"], version: 2}], edition: "one", optionalFeatureTypes: {HT: "Heritage Trait"}},
		race: [{name: "Brewling", source: "HBX", entries: ["A test."]}, {name: "Foreign", source: "PHB"}],
		raceFluff: [{name: "Brewling", source: "HBX", entries: ["Long text"], images: [{type: "image", href: {type: "external", url: "https://raw.githubusercontent.com/me/brew/main/a.png"}}]}],
		adventureData: [{data: ["not used"]}],
	});
	const {brews: [first]} = checkBrews([{name: "a", text}]);
	assert.equal(first.data.adventureData, undefined);
	assert.equal(first.data.raceFluff.length, 1);
	assert.deepEqual(checkBrews([{name: "a", text: JSON.stringify(first.data)}]).brews[0].data, first.data);
});

test("the address of homebrew names a file or a repository", async () => {
	const of = text => brewAddress(text, {secure: true});
	const raw = "https://raw.githubusercontent.com/me/brew";
	assert.deepEqual(of("https://github.com/me/brew"), {repo: `${raw}/HEAD/`});
	assert.deepEqual(of("https://github.com/me/brew/tree/main"), {repo: `${raw}/main/`});
	assert.deepEqual(of("https://github.com/me/brew/blob/main/class/Tester;%20A%20Class.json?raw=true"), {file: `${raw}/main/class/Tester;%20A%20Class.json`});
	assert.deepEqual(of("https://files.example/a.json?key=1#x"), {file: "https://files.example/a.json?key=1"});
	assert.throws(() => of("http://files.example/a.json"), code("https"));
	assert.throws(() => of("a.json"), code("address"));
	await assert.rejects(addBrewFrom("https://files.example/a.json", {fetchFile: async () => new Response("", {status: 404})}), code("brewMissing"));
	await assert.rejects(addBrewFrom("https://files.example/a.json", {fetchFile: async () => {
		throw new TypeError("Failed to fetch");
	}}), code("brewUnreachable"));
	await assert.rejects(addBrewFrom("https://files.example/My%20Brew.json", {fetchFile: async () => new Response("<html>")}), /My Brew: Invalid JSON/);
});

test("an address counts only when the data is there", async t => {
	const stored = new Map();
	globalThis.localStorage = {getItem: k => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, v)};
	globalThis.location = {protocol: "https:"};
	t.after(() => {
		delete globalThis.localStorage;
		delete globalThis.location;
	});
	const answer = make => ({fetchFile: async url => make(url)});
	assert.equal(currentChoice(), null);
	assert.equal(readSource(), null);
	const asked = [];
	await chooseAddress("https://5e.example/data/", "", answer(url => {
		asked.push(url);
		return new Response("{\"fighter\":\"class-fighter.json\"}");
	}));
	assert.deepEqual(asked, ["https://5e.example/data/class/index.json"]);
	const good = {kind: "url", url: "https://5e.example/", images: null};
	assert.deepEqual(currentChoice(), good);
	assert.deepEqual(readSource(), {data: {base: "https://5e.example/data/"}, images: "https://5e.example/img/", website: "https://5e.example/"});

	// A wrong address leaves the old choice.
	const wrong = (make, expected) => assert.rejects(chooseAddress("https://other.example/", "", answer(make)), code(expected));
	await wrong(() => new Response("", {status: 404}), "noData");
	await wrong(() => new Response("", {status: 403}), "noData");
	await wrong(() => new Response("<html>"), "noData");
	await wrong(() => new Response("[]"), "noData");
	await wrong(() => {
		throw new TypeError("Failed to fetch");
	}, "unreachable");
	assert.deepEqual(currentChoice(), good);

	// The pictures can lie elsewhere, and a host for files has no pages for links.
	await chooseAddress("https://raw.githubusercontent.com/me/copy/main", "https://img.example/x", answer(() => new Response("{\"a\":\"b\"}")));
	assert.deepEqual(readSource(), {data: {base: "https://raw.githubusercontent.com/me/copy/main/data/"}, images: "https://img.example/x/", website: null});

	// Basic Auth: in the fields or in the address. Only the host of the data gets the login.
	const sent = [];
	const guarded = {fetchFile: async (url, {headers}) => {
		sent.push([url, headers.Authorization]);
		return headers.Authorization === `Basic ${Buffer.from("me:pä:ss").toString("base64")}` ? new Response("{\"a\":\"b\"}") : new Response("", {status: 401});
	}};
	const login = {user: "me", pass: "pä:ss"};
	await assert.rejects(chooseAddress("https://safe.example/", "", guarded), code("login"));
	await assert.rejects(chooseAddress("https://safe.example/", "", {...guarded, login: {user: "me", pass: "no"}}), code("loginWrong"));
	await assert.rejects(chooseAddress("https://safe.example/", "", {login, fetchFile: async () => {
		throw new TypeError("Failed to fetch");
	}}), code("unreachableLogin"));
	for (const [address, options] of [["https://me:p%C3%A4%3Ass@safe.example/5e", {}], ["https://safe.example/5e/", {login}]]) {
		await chooseAddress(address, "", {...guarded, ...options});
		assert.deepEqual(currentChoice(), {kind: "url", url: "https://safe.example/5e/", images: null, login});
	}
	assert.equal(sent.at(-1)[0], "https://safe.example/5e/data/class/index.json");
	assert.deepEqual(readSource(), {data: {base: "https://safe.example/5e/data/", login}, images: "https://safe.example/5e/img/", imageLogin: login, website: "https://safe.example/5e/"});
	assert.deepEqual([loginFor("https://safe.example/brew.json"), loginFor("https://safe.example:8443/"), loginFor("http://safe.example/"), loginFor("nonsense")], [login, null, null, null]);
	assert.equal(sharing.kind(), "login");
	await chooseAddress("https://safe.example/", "https://img.example/", {...guarded, login});
	assert.equal(readSource().imageLogin, undefined);

	stored.set("ledger.source", "no json");
	assert.equal(currentChoice(), null);
	stored.set("ledger.source", JSON.stringify({kind: "zip", name: "a.zip", images: null}));
	assert.deepEqual(readSource(), {data: {base: STORED_BASE, stored: true}, images: null, website: null});
});

test("homebrew with special characters in the source id, or with many sources, is accepted", () => {
	const brew = ids => ({name: "a", text: JSON.stringify({_meta: {sources: ids.map(json => ({json}))}, feat: ids.map(source => ({name: "Mock Feat", source, entries: ["A test."]}))})});
	const many = n => Array.from({length: n}, (_, i) => `Mock${i}`);
	for (const ids of [["Mock+"], ["Mock&Brew"], ["MOCK!"], many(50)]) {
		const {brews, problems} = checkBrews([brew(ids)]);
		assert.deepEqual(problems, []);
		assert.equal(brews[0].data.feat.length, ids.length);
	}
	for (const ids of [["Mock|Brew"], ["<b>"], ["Mock\"Brew"], ["Mock/Brew"], ["x".repeat(81)], many(51)]) assert.equal(checkBrews([brew(ids)]).problems.length, 1, ids[0]);
});

test("each file of the rules data comes with a question for the newest one", async () => {
	const asked = [];
	const loader = new FetchLoader("https://data.example/data/", {fetchFile: async (url, {method = "GET", cache}) => {
		asked.push([url.split("/data/")[1], method, cache]);
		return new Response("{}");
	}});
	await loader.loadJson("races.json");
	await loader.look("races.json");
	assert.deepEqual(asked, [["races.json", "GET", "no-cache"], ["races.json", "HEAD", "no-cache"]]);
});
