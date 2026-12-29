// What the server asks of the 5etools source: a few requests at the same time, and the question for changes.
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import {tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {loadConfig} from "../../server/config.js";
import {createServer} from "../../server/index.js";

const PNG = Buffer.from("iVBORw0KGgo=", "base64");
const until = async (what, fits) => {
	for (let i = 0; i < 400; i++) {
		if (fits()) return;
		await new Promise(done => setTimeout(done, 50));
	}
	assert.fail(`Nothing happened: ${what}`);
};

/** A 5etools site that counts its open requests, and a server that reads it. */
async function open (dataRefreshHours) {
	const dir = await writeFixtures(await tempDir("ledger-source-fx-"));
	const seen = {open: 0, most: 0, conditional: 0, pictures: 0};
	const site = http.createServer(async (req, res) => {
		seen.most = Math.max(seen.most, ++seen.open);
		await new Promise(done => setTimeout(done, 10));
		seen.open--;
		if (req.url.startsWith("/img/")) {
			seen.pictures++;
			return res.writeHead(200, {"Content-Type": "image/png"}).end(PNG);
		}
		const buf = await fs.readFile(path.join(dir, req.url)).catch(() => null);
		if (!buf) return res.writeHead(404).end();
		const etag = `"${buf.length}-${(await fs.stat(path.join(dir, req.url))).mtimeMs}"`;
		if (req.headers["if-none-match"]) seen.conditional++;
		if (req.headers["if-none-match"] === etag) return res.writeHead(304).end();
		res.writeHead(200, {"Content-Type": "application/json", "ETag": etag}).end(buf);
	});
	await new Promise(done => site.listen(0, "127.0.0.1", done));
	const storageDir = await tempDir("ledger-source-st-");
	await fs.writeFile(path.join(storageDir, "settings.json"), JSON.stringify({dataSource: {mode: "url", url: `http://127.0.0.1:${site.address().port}/`}}));
	const app = await createServer({...loadConfig({}), storageDir, cacheDir: path.join(storageDir, "cache"), staticDir: path.join(dir, "no-static"), port: 0, host: "127.0.0.1", logRequests: false, dataRefreshHours}, {log: () => {}});
	await app.start();
	return {app, dir, seen, close: async () => {
		await app.stop();
		site.close();
	}};
}

test("the first load and 40 pictures together have at most four open requests", async () => {
	const {app, seen, close} = await open(24);
	try {
		const {ImageCache} = await import("../../server/images.js");
		const images = new ImageCache({dir: await tempDir("ledger-source-img-"), maxBytes: 1e6, loaderRef: () => app.data});
		await images.init();
		await until("the source is known", () => app.data.loader);
		const pictures = await Promise.all(Array.from({length: 40}, (_, i) => images.get(`races/TST/${i}.png`)));
		assert.ok(pictures.every(p => p?.type === "image/png"));
		await until("the data is there", () => app.data.compendium);
		assert.equal(seen.pictures, 40);
		assert.equal(seen.most, 4);
	} finally {
		await close();
	}
});

test("the running server asks for changes, and it builds the data again only after a change", async () => {
	const {app, dir, seen, close} = await open(1 / 3600); // one second
	try {
		await until("the data is there", () => app.data.compendium);
		const first = app.data.compendium;
		const {lastRefresh, builtAt} = app.data.status;
		await until("a question for changes", () => app.data.status.lastRefresh !== lastRefresh && app.data.status.state === "ready");
		assert.ok(seen.conditional > 0);
		assert.equal(app.data.compendium, first, "no new build without a change");
		assert.equal(app.data.status.builtAt, builtAt);
		const file = path.join(dir, "data", "feats.json");
		const feats = JSON.parse(await fs.readFile(file, "utf8"));
		feats.feat.push({name: "Fresh Feat", source: "TST", entries: ["New."]});
		await fs.writeFile(file, JSON.stringify(feats));
		await until("a new build", () => app.data.compendium !== first);
		assert.match(app.data.compendium.json, /Fresh Feat/);
	} finally {
		await close();
	}
});
