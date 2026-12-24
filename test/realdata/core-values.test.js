// The check of the core values against a real 5etools copy.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {CORE_VALUES, measureCoreValues} from "../../shared/engine/core-values.js";

const opts = {skip: process.env.FIVETOOLS_DIR ? false : "FIVETOOLS_DIR is not set"};

test("the data has every core value, with room for new books, and no check is idle", opts, async () => {
	const bundle = JSON.parse((await buildCompendium(new DataLoader({dir: process.env.FIVETOOLS_DIR}), [])).json);
	assert.deepEqual(bundle.meta.missing, []);
	const rows = measureCoreValues(bundle, bundle.sources);
	assert.deepEqual(rows.filter(r => r.found < 1.4 * r.share).map(r => `${r.what} ${r.rules}: ${r.found.toFixed(3)} of at least ${r.share}`), []);
	const ran = new Set([...rows.map(r => r.what), "action"]);
	assert.deepEqual(CORE_VALUES.filter(name => !ran.has(name)), []);
});
