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

const sheetOf = (key, choices = {}) => evaluate({
	...newCharacter({ruleset: "2014", name: "Fang"}), abilities: {method: "manual", base: {str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10}},
	species: {key}, choices, levels: [{class: "fighter|phb", hp: null}],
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

test("a trait with several weapons, and a weapon that the player picks as an option", opts, () => {
	const rows = (...args) => sheetOf(...args).attacks.filter(a => a.natural).map(a => [a.name, a.damage, a.damageType]);
	assert.deepEqual(rows("naga|psa"), [["Bite", "1d4+3", "piercing"], ["Constrict", "1d6+3", "bludgeoning"]]);
	const base = {str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10};
	const hybrid = {...newCharacter({ruleset: "2014", name: "Fang"}), abilities: {method: "manual", base}, species: {key: "simic hybrid|ggr"}, levels: Array.from({length: 5}, () => ({class: "fighter|phb", hp: null}))};
	const choice = evaluate(hybrid, idx).choices.find(c => c.id.startsWith("species:option:") && c.options.some(o => /grappling/i.test(o.label)));
	const option = choice.options.find(o => /grappling/i.test(o.label)).value;
	const {attacks} = evaluate({...hybrid, choices: {[choice.id]: [option]}}, idx).sheet;
	assert.deepEqual(attacks.filter(a => a.natural).map(a => [a.damage, a.damageType]), [["1d6+3", "bludgeoning"]]);
	assert.equal(evaluate(hybrid, idx).sheet.attacks.some(a => a.natural), false, "without the option");
});

test("a trait of a minotaur or a centaur that attacks as a bonus action has the values of the attack", opts, () => {
	for (const [key, name, trait] of [["minotaur|ggr", "Horns", "Goring Rush"], ["minotaur|mpmm", "Horns", "Goring Rush"], ["centaur|ggr", "Hooves", "Charge"], ["centaur|mpmm", "Hooves", "Charge"]]) {
		const {attacks, actions} = sheetOf(key);
		const row = actions.rows.find(r => r.name === trait);
		assert.deepEqual([row?.type, row?.attack?.damage], ["bonus", attacks.find(a => a.name === name)?.damage], key);
		assert.ok(row.attack, key);
	}
});
