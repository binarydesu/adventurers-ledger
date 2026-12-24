// The data source of the hosted edition: the address of a 5etools copy, and the reader of a 5etools ZIP.
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {ZIP_BASE, checkSourceUrl, cleanSourceUrl, packedFetch, readDataZip} from "../../client/src/backend/static/data-source.js";
import {FetchLoader} from "../../client/src/backend/static/fetch-loader.js";
import {listZip, unpack} from "../../client/src/backend/static/zip.js";
import en from "../../client/src/i18n/en.js";
import {writeZip} from "../../scripts/zip.mjs";
import {buildCompendium} from "../../server/data/compendium.js";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";

const code = expected => e => {
	assert.ok(en[`source.error.${e.code}`], `the user gets a text for ${e.code}`);
	assert.equal(e.code, expected);
	return true;
};

test("the address of a 5etools copy: any page of it is enough", () => {
	for (const [typed, url] of [
		["https://tools.example.org", "https://tools.example.org/"],
		["  tools.example.org/5e ", "https://tools.example.org/5e/"],
		["https://tools.example.org/5e/races.html#elf_phb", "https://tools.example.org/5e/"],
		["https://tools.example.org/5e/data/?x=1", "https://tools.example.org/5e/"],
		["https://tools.example.org//", "https://tools.example.org/"],
		["http://localhost:5050/index.html", "http://localhost:5050/"],
		["http://127.0.0.1:5050", "http://127.0.0.1:5050/"],
	]) assert.equal(cleanSourceUrl(typed), url, typed);
	for (const bad of ["", "   ", null, "ftp://example.org/", "javascript://example.org/", "https://", `https://example.org/${"a".repeat(400)}`]) assert.throws(() => cleanSourceUrl(bad), code("address"), String(bad));
	assert.throws(() => cleanSourceUrl("http://tools.example.org/"), code("https"));
	assert.throws(() => cleanSourceUrl("https://me:secret@tools.example.org/"), code("login"));
});

test("the check of an address says what is wrong, and sends no login", async () => {
	const asked = [];
	const answer = res => async (url, init) => {
		asked.push([url, init.credentials]);
		return res;
	};
	const json = value => ({ok: true, status: 200, json: async () => value});
	await checkSourceUrl("https://a.example/", answer(json({fighter: "class-fighter.json"})));
	assert.deepEqual(asked, [["https://a.example/data/class/index.json", "omit"]]);
	await assert.rejects(checkSourceUrl("https://a.example/", async () => {
		throw new TypeError("Failed to fetch");
	}), code("blocked"));
	await assert.rejects(checkSourceUrl("https://a.example/", answer({ok: false, status: 401})), code("login"));
	await assert.rejects(checkSourceUrl("https://a.example/", answer({ok: false, status: 404})), code("noData"));
	for (const value of [null, [], {}, {a: 1}, "x"]) await assert.rejects(checkSourceUrl("https://a.example/", answer(json(value))), code("noData"));
	await assert.rejects(checkSourceUrl("https://a.example/", answer({ok: true, status: 200, json: async () => JSON.parse("<!doctype html>")})), code("noData"));
});

const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ledger-zip-"));
const copy = await writeFixtures(path.join(dir, "5etools"));
const names = (await fs.readdir(copy, {recursive: true, withFileTypes: true})).filter(e => e.isFile()).map(e => path.relative(copy, path.join(e.parentPath, e.name)).split(path.sep).join("/"));
async function zip (folder, list = names, generated = []) {
	const file = path.join(dir, `${Math.random()}.zip`);
	await writeZip(file, folder, list.map(n => [n, path.join(copy, n), 0o644]), generated);
	return fs.readFile(file);
}
const good = await zip("5etools-src-main", names, [["js/parser.js", "no data"], ["data/secret/private.json", "{}"], ["node_modules/x/data/class/index.json", "{}"]]);

test("a ZIP gives the same rules data as the folder", async () => {
	const files = await readDataZip(new Blob([good]));
	const byPath = new Map(files.map(f => [f.path, f]));
	assert.ok(byPath.has("class/index.json"));
	assert.ok(!files.some(f => /private|parser|\.png/.test(f.path)), "only the data files that the app reads");
	const fromZip = await buildCompendium(new FetchLoader(ZIP_BASE, {fetchFile: packedFetch(ZIP_BASE, async p => byPath.get(p))}), []);
	const fromFolder = await buildCompendium(new FetchLoader("https://site.example/data/", {fetchFile: async href => {
		const text = await fs.readFile(path.join(copy, new URL(href).pathname), "utf8").catch(() => null);
		return text == null ? {ok: false, status: 404} : {ok: true, status: 200, text: async () => text};
	}}), []);
	assert.deepEqual({...fromZip.bundle, meta: null}, {...fromFolder.bundle, meta: null});
	assert.ok(fromZip.bundle.classes?.length || Object.keys(fromZip.bundle).length > 5);
});

test("a ZIP without a folder around it, and stored files without compression", async () => {
	assert.ok((await readDataZip(new Blob([await zip("")]))).length > 5);
	assert.equal(await unpack({method: 0, size: 2, bytes: new TextEncoder().encode("ok")}), "ok");
});

test("a ZIP that is wrong, cut off or made to do harm is refused", async () => {
	const refuse = (buffer, why) => assert.rejects(readDataZip(new Blob([buffer])), code(why));
	await refuse(Buffer.from("no zip"), "notZip");
	await refuse(Buffer.alloc(0), "notZip");
	await refuse(good.subarray(0, good.length - 40), "notZip");
	await refuse(await zip("", names.filter(n => !n.startsWith("data/class/"))), "noData");
	await refuse(await zip("", [], [["data/class/index.json", "<html>"]]), "noData");

	const end = good.length - 22;
	const change = edit => {
		const copyOf = Buffer.from(good);
		edit(copyOf, copyOf.readUInt32LE(end + 16));
		return copyOf;
	};
	await refuse(change(b => b.writeUInt16LE(0xffff, end + 10)), "tooLarge"); // ZIP64
	await refuse(change(b => b.writeUInt32LE(b.length, end + 16)), "damaged");
	await refuse(change((b, list) => b.writeUInt32LE(0, list)), "damaged");
	// The fields of the entry "class/index.json" in the list of the ZIP.
	const inIndex = (at, write) => change((b, list) => {
		const name = b.indexOf("5etools-src-main/data/class/index.json", list);
		write(b, name - 46 + at);
	});
	await refuse(inIndex(8, (b, at) => b.writeUInt16LE(1, at)), "locked");
	await refuse(inIndex(10, (b, at) => b.writeUInt16LE(12, at)), "damaged");
	await refuse(inIndex(24, (b, at) => b.writeUInt32LE(0x7fffffff, at)), "tooLarge");
	await refuse(inIndex(42, (b, at) => b.writeUInt32LE(b.length - 5, at)), "damaged");
	// The size in the list is a lie: the reader stops there.
	await refuse(inIndex(24, (b, at) => b.writeUInt32LE(3, at)), "noData");
});

test("unpacking stops at the size that the ZIP names", async () => {
	const file = await zip("", [], [["bomb.txt", "0".repeat(5_000_000)]]);
	const blob = new Blob([file]);
	const [entry] = await listZip(blob);
	assert.equal(entry.size, 5_000_000);
	const {readPacked} = await import("../../client/src/backend/static/zip.js");
	const packed = await readPacked(blob, entry);
	assert.equal((await unpack(packed)).length, 5_000_000);
	await assert.rejects(unpack({...packed, size: 1000}), code("damaged"));
});
