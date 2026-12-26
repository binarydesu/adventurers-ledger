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

test("the fields that change a value of the base item have an effect, and the other variants keep its values", opts, async () => {
	const {idx} = await load();
	const seen = new Set();
	for (const variant of idx.magicvariants.values()) {
		const inh = variant.inherits;
		for (const {base, item} of itemsOf(idx, variant)) {
			const what = `${item.name} (${variant.name})`;
			const start = inh.nameRemove ? base.name.replaceAll(inh.nameRemove, "") : base.name;
			assert.equal(item.name, `${inh.namePrefix || ""}${start}${inh.nameSuffix || ""}`, what);
			for (const field of ["weight", "value"]) {
				const m = /^\[\[baseItem\.\w+\]\] ([*+]) (\d+)$/.exec(inh[`${field}Expression`] || "");
				assert.equal(Boolean(inh[`${field}Expression`]), Boolean(m), `the data has only formulas that this test knows (${what})`);
				const from = inh[field] ?? base[field];
				// The price of the plain item is only for the formula.
				const want = m && typeof from === "number" ? (m[1] === "*" ? from * m[2] : from + Number(m[2])) : field === "value" ? inh.value : from;
				assert.equal(item[field], want, `${field} of ${what}`);
				if (m) seen.add(`${field}${m[1]}`);
			}
			assert.deepEqual(item.property, inh.propertyAdd ? [...(base.property || []), ...inh.propertyAdd] : inh.property || base.property, what);
			if (inh.propertyAdd) seen.add("property");
		}
	}
	assert.deepEqual([...seen].sort(), ["property", "value*", "value+", "weight*"]);
});

test("no text of a variant has a placeholder or the code of a damage type", opts, async () => {
	const {idx} = await load();
	const words = new Set();
	for (const variant of idx.magicvariants.values()) for (const {item} of itemsOf(idx, variant)) {
		const text = JSON.stringify(item.entries);
		assert.ok(!text.includes("{="), item.name);
		if (/slaying/i.test(item.name)) words.add(/"(An? [a-z -]+) of slaying is/.exec(text)?.[1]);
		const kind = /takes an extra 7 (\w*) ?damage/.exec(text);
		if (kind) assert.match(kind[1], /^(|piercing|slashing|bludgeoning|radiant|necrotic|force|cold|fire|lightning|acid|poison|psychic|thunder)$/, item.name);
		if (kind) words.add(kind[1]);
	}
	for (const word of ["An arrow", "A crossbow bolt", "slashing"]) assert.ok(words.has(word), `${word}: ${[...words]}`);
});
