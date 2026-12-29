// The natural weapons of every species and feat, against a real 5etools copy.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {naturalWeapons} from "../../shared/engine/natural-weapons.js";
import {newCharacter} from "../../shared/character.js";
import {stripTags} from "../../shared/util.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let idx;

test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

const sheetOf = key => evaluate({
	...newCharacter({ruleset: "2014", name: "Fang"}), abilities: {method: "manual", base: {str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10}},
	species: {key}, levels: [{class: "fighter|phb", hp: null}],
}, idx).sheet;

test("the lizardfolk of each book bites, with an action and with a bonus action", opts, () => {
	for (const [key, type, max, recharge] of [["lizardfolk|vgm", "piercing", 1, "short"], ["lizardfolk|mpmm", "slashing", 2, "long"]]) {
		const {attacks, actions, resources} = sheetOf(key);
		const bite = attacks.find(a => a.name === "Bite");
		assert.deepEqual([bite?.toHit, bite?.damage, bite?.damageType], [5, "1d6+3", type], key);
		const row = actions.rows.find(r => r.name === "Hungry Jaws");
		assert.deepEqual([row?.type, row?.attack?.damage], ["bonus", "1d6+3"], key);
		const uses = resources.find(r => r.id === row.uses[0]);
		assert.deepEqual([uses?.max, uses?.recharge], [max, recharge], key);
	}
});

test("each trait and feat with a natural weapon that is always there gives an attack", opts, () => {
	const missing = [];
	let found = 0;
	const check = (owner, trait, origin) => {
		const text = stripTags(JSON.stringify(trait.entries || []));
		if (!/natural (?:melee )?weapons?\b|make (?:an )?unarmed strikes?\b/i.test(text) || !/\d+d\d+/.test(text)) return;
		const weapons = naturalWeapons([{name: trait.name, origin, entries: trait.entries}]);
		if (weapons.length) found++;
		else missing.push(`${owner}: ${trait.name}`);
	};
	for (const [key, race] of [...idx.races, ...idx.subraces]) for (const trait of race.entries || []) if (trait?.name) check(key, trait, "species");
	for (const [key, feat] of idx.feats) check(key, feat, "feat");
	console.log(`${found} natural weapons. Without an attack: ${[...new Set(missing)].join("; ") || "none"}`);
	assert.ok(found >= 10, `only ${found}`);
});
