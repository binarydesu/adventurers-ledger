// The cache of the data files over HTTP: each address has its own files.
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import {tempDir} from "../helpers/helpers.mjs";
import {DataLoader} from "../../server/data/loader.js";

/** A site with one data file. It answers 304 when the ETag fits, and it notes what it was asked. */
async function site (name) {
	const asked = [];
	const server = http.createServer((req, res) => {
		asked.push(req.headers["if-none-match"] || null);
		if (req.headers["if-none-match"] === "\"same\"") return res.writeHead(304).end();
		res.writeHead(200, {"Content-Type": "application/json", "ETag": "\"same\""}).end(JSON.stringify({name}));
	});
	await new Promise(done => server.listen(0, "127.0.0.1", done));
	return {url: `http://127.0.0.1:${server.address().port}/`, asked, close: () => server.close()};
}

test("a new address of the source gives the data of the new source, and the old files go", async () => {
	const cacheDir = await tempDir("ledger-cache-");
	const [one, two] = [await site("one"), await site("two")];
	const load = async (url, {revalidate = false} = {}) => {
		const loader = new DataLoader({url, cacheDir});
		loader.forceRevalidate = revalidate;
		return [(await loader.loadJson("feats.json")).name, loader];
	};
	try {
		assert.equal((await load(one.url))[0], "one");
		assert.equal((await load(one.url))[0], "one");
		assert.deepEqual(one.asked, [null], "the second time comes from the cache");
		// A refresh of the same address sends its ETag. The first question to another address does not.
		assert.equal((await load(one.url, {revalidate: true}))[0], "one");
		assert.deepEqual(one.asked, [null, "\"same\""]);
		const [name, loader] = await load(two.url, {revalidate: true});
		assert.equal(name, "two");
		assert.deepEqual(two.asked, [null]);
		await fs.writeFile(path.join(cacheDir, "data", "old.json"), "{}"); // from a version before the folders
		assert.equal((await fs.readdir(path.join(cacheDir, "data"))).length, 3);
		await loader.forgetOtherSites();
		assert.equal((await fs.readdir(path.join(cacheDir, "data"))).length, 1);
		assert.equal((await load(two.url))[0], "two");
		assert.equal(two.asked.length, 1);
	} finally {
		one.close();
		two.close();
	}
});
