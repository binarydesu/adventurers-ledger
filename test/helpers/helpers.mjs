// Shared test helpers.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";

export async function tempDir (prefix = "ledger-test-") {
	return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

let cached = null;
export async function fixtureIndex () {
	if (cached) return cached;
	const dir = await writeFixtures(await tempDir("ledger-fx-"));
	const res = await buildCompendium(new DataLoader({dir}), [], () => {});
	cached = {dir, res, idx: createIndex(JSON.parse(res.json))};
	return cached;
}

/** Deterministic RNG for reproducible randomizer tests (mulberry32). */
export function seededRand (seed = 1) {
	let a = seed >>> 0;
	return max => {
		a = (a + 0x6D2B79F5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		return 1 + Math.floor(r * max);
	};
}
