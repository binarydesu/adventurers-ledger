// The monsters that are made with a template of 5etools, such as "Cat Skeleton".
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";

const dir = process.env.FIVETOOLS_DIR;
test("each template is applied, and no variable of a template is left in a text", {skip: !dir}, async () => {
	const res = await buildCompendium(new DataLoader({dir}), [], () => {});
	const {monsterTemplate} = JSON.parse(await fs.readFile(path.join(dir, "data/bestiary/template.json"), "utf8"));
	assert.ok(monsterTemplate.length > 50);
	assert.equal(res.monsterStats.filter(m => /<\$|NaN/.test(JSON.stringify(m))).length, 0);
	const typeOf = k => res.monsterIndex.find(m => m.k === k)?.type;
	assert.equal(typeOf("cat skeleton|cos"), "undead");
	assert.equal(typeOf("cat|mm"), "beast");
});
