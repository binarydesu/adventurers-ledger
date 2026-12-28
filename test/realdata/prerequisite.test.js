// Every kind of prerequisite and every feat category of the 5etools data has a text in the app.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {PREREQUISITE_KINDS, featCategoryName, prerequisiteText} from "../../shared/prerequisite.js";

const dir = process.env.FIVETOOLS_DIR;

test("prerequisites and feat categories", {skip: dir ? false : "FIVETOOLS_DIR is not set"}, async () => {
	const {feat, optionalfeature} = JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json);
	const all = [...feat, ...optionalfeature].filter(e => e.prerequisite);
	assert.ok(all.length > 100);
	const kinds = new Set(all.flatMap(e => e.prerequisite.flatMap(p => Object.keys(p))));
	assert.deepEqual([...kinds].filter(k => !PREREQUISITE_KINDS.includes(k)), []);
	assert.deepEqual(all.filter(e => !prerequisiteText(e.prerequisite) || /undefined|\[object|\{@|\|/.test(prerequisiteText(e.prerequisite))).map(e => e.name), []);
	const categories = [...new Set(feat.map(f => f.category).filter(Boolean))];
	assert.deepEqual(categories.filter(c => featCategoryName(c) === c), []);
});
