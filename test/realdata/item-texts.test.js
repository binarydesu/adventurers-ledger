// What items give only in their text, on real data: values while the character uses the item, and counters. A change of the
// readers or of the data format that loses them makes the numbers smaller. The numbers have room for another version of
// the data.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {itemUses} from "../../shared/engine/item-uses.js";
import {itemValues} from "../../shared/engine/item-values.js";
import {newCharacter} from "../../shared/character.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
/** The values of an item in lists, also those for the rolls. */
const listsOf = ({rolls, ...values}) => [...Object.values(values), ...Object.values(rolls)];
const isFilled = value => (Array.isArray(value) ? value.length > 0 : Boolean(value));
const givesValue = item => listsOf(itemValues(item)).some(isFilled);

let idx;
test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

test("many items give values and counters by their text", opts, () => {
	const items = [...idx.items.values(), ...[...idx.magicvariants.values()].map(v => ({...v, ...v.inherits}))];
	const [values, uses] = [items.filter(givesValue), items.filter(({entries}) => itemUses(entries).length)];
	console.log(`${values.length} items with values, ${uses.length} with counters`);
	assert.ok(values.length >= 75, `${values.length} items with values`);
	assert.ok(uses.length >= 330, `${uses.length} items with counters`);
});

for (const ruleset of ["2014", "2024"]) {
	test(`each item with a value in its text changes the sheet of a character (${ruleset})`, opts, () => {
		const cls = ruleset === "2024" ? "wizard|xphb" : "wizard|phb";
		const char = {...newCharacter({ruleset}), levels: Array.from({length: 5}, () => ({class: cls, hp: null}))};
		// A bonus with melee or ranged weapons needs such weapons.
		const weapons = ["longsword", "longbow"].map(name => ({id: name, ref: `${name}|${ruleset === "2024" ? "xphb" : "phb"}`, qty: 1, equipped: true}));
		const sheetWith = (key, less = idx) => {
			const {sheet} = evaluate({...char, inventory: [{id: "it", ref: key, qty: 1, equipped: true, attuned: true}, ...weapons]}, less);
			return JSON.stringify({...sheet, inventory: null, resources: null});
		};
		const same = [];
		for (const [key, item] of idx.items) {
			const {twice, knownSkills, texts, ...values} = itemValues(item);
			if (!listsOf(values).some(isFilled)) continue;
			const without = {...idx, items: new Map(idx.items).set(key, {...item, entries: []})};
			if (sheetWith(key) === sheetWith(key, without)) same.push(key);
		}
		assert.ok(same.length <= 5, same.join("\n"));
	});
}
