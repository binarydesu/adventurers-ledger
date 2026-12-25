// Magic variants against a real 5etools copy.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex, variantKey} from "../../shared/engine/data-index.js";
import {basesFor} from "../../shared/engine/loot-generator.js";
import {resolveItem} from "../../shared/engine/items.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};

let loaded = null;
const load = () => (loaded ||= (async () => ({
	raw: JSON.parse(fs.readFileSync(path.join(dir, "data", "magicvariants.json"), "utf8")).magicvariant,
	idx: createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json)),
}))());
const itemsOf = (idx, variant) => ["2014", "2024"].flatMap(ruleset => basesFor(idx, variant, ruleset)).map(base => ({base, item: resolveItem(idx, {variant: variantKey(variant), base: `${base.name}|${base.source}`})}));

test("the variants that copy another one have its fields, and each variant keeps its key", opts, async () => {
	const {raw, idx} = await load();
	assert.deepEqual([...idx.magicvariants.keys()].sort(), raw.map(variantKey).sort());
	const copies = raw.filter(v => v._copy);
	assert.ok(copies.length >= 5);
	for (const v of copies) {
		const done = idx.magicvariants.get(variantKey(v));
		const from = idx.magicvariants.get(variantKey(v._copy));
		assert.ok(done.requires.length && done.inherits.entries.length > from.inherits.entries.length, v.name);
		assert.deepEqual(from.inherits.resist?.filter(x => !done.inherits.resist.includes(x)) || [], [], v.name);
		const items = itemsOf(idx, done);
		assert.ok(items.length > 0, v.name);
		for (const {base, item} of items) assert.deepEqual([item.name, item.source, item.rarity], [`${done.inherits.namePrefix}${base.name}${done.inherits.nameSuffix}`, v.source, v._copy._mod["inherits.rarity"].value]);
	}
});
