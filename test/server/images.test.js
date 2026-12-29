// The store for pictures: what it asks for again, and what it deletes when it is full.
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {tempDir} from "../helpers/helpers.mjs";
import {ImageCache} from "../../server/images.js";

async function cache (maxBytes = 1e6) {
	const asked = [];
	const images = new ImageCache({dir: await tempDir("ledger-img-"), maxBytes, loaderRef: () => ({
		loadImage: async p => {
			asked.push(p);
			if (p.includes("Missing")) throw new Error("not there");
			return {buf: Buffer.alloc(100), type: "image/png"};
		},
	})});
	await images.init();
	return {images, asked};
}

test("a stored picture comes from the disk, and two requests at once load it one time", async () => {
	const {images, asked} = await cache();
	const [a, b] = await Promise.all([images.get("races/TST/A.png"), images.get("races/TST/A.png")]);
	assert.deepEqual([a.type, b.buf.length, (await images.get("races/TST/A.png")).type], ["image/png", 100, "image/png"]);
	assert.deepEqual(asked, ["races/TST/A.png"]);
});

test("a picture that is not there is not asked for again within an hour", async () => {
	const {images, asked} = await cache();
	for (let i = 0; i < 3; i++) assert.equal(await images.get("races/TST/Missing.png"), null);
	assert.equal(asked.length, 1);
	images.missing.set("races/TST/Missing.png", Date.now() - 3601e3);
	await images.get("races/TST/Missing.png");
	assert.equal(asked.length, 2);
});

test("a full store deletes the pictures that nobody used for the longest time", async () => {
	const {images} = await cache(1000);
	const names = ["A", "B", "C", "D"].map(n => `races/TST/${n}.png`);
	images.lastEvict = Date.now(); // not while the test fills the store
	for (const [i, name] of names.entries()) {
		await images.get(name);
		const at = new Date(Date.now() - (10 - i) * 60e3);
		await fs.utimes(images.fileFor(name), at, at);
	}
	images.maxBytes = 300;
	images.lastEvict = 0;
	await images.maybeEvict();
	const left = [];
	for (const name of names) if (await fs.stat(images.fileFor(name)).catch(() => null)) left.push(name.at(-5));
	assert.deepEqual(left, ["C", "D"], "it goes down to 90 %");
	assert.deepEqual(await images.usage(), {bytes: 200, files: 2});
});
