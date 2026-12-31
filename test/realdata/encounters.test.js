// The tables of the encounter planner and the loot generator, against a real 5etools copy. The test knows the form of the
// tables and not their numbers.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {assess, budgets, suggestEncounters, suggestionPool, xpTable} from "../../shared/engine/encounter.js";
import {THEMES, carriedLoot, hoardLoot} from "../../shared/engine/loot-generator.js";
import {parseDrop} from "../../shared/loot.js";
import {resolveItem} from "../../shared/engine/items.js";
import {decodeMonsterList} from "../../client/src/lib/monster-list.js";
import {seededRand} from "../helpers/helpers.mjs";
import {RULES} from "../../shared/engine/rule-differences.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let idx;
let tables;
let monsters;

test("load data", opts, async () => {
	const res = await buildCompendium(new DataLoader({dir}), []);
	idx = createIndex(JSON.parse(res.json));
	({tables} = JSON.parse(res.gameTables.json));
	monsters = decodeMonsterList(JSON.parse(res.monsterList.json));
});

test("every table is there and in order", opts, () => {
	const rising = list => list.every((n, i) => !i || n > list[i - 1]);
	assert.equal(tables.xp.length, 34);
	assert.ok(rising(tables.xp.slice(1).map(([, xp]) => xp)));
	for (const ruleset of ["2014", "2024"]) {
		assert.equal(tables.budget[ruleset].length, 20);
		assert.ok(tables.budget[ruleset].every(rising));
		assert.equal(budgets(tables, ruleset, [3, 3]).length, RULES.difficulties[ruleset].length);
		const loot = tables.loot[ruleset];
		assert.deepEqual([loot.individual.length, loot.hoard.length], [4, 4]);
		assert.ok([...loot.gems, ...loot.art].every(([value, list]) => value > 0 && list.length > 0));
		// Each table covers every roll of a d100.
		for (const rows of [...loot.individual.map(x => x.rows), ...loot.hoard.map(x => x.rows), ...loot.magic.map(([, x]) => x)]) {
			for (let roll = 1; roll <= 100; roll++) assert.equal(rows.filter(([min, max]) => roll >= min && roll <= max).length, 1, `${ruleset}: ${roll}`);
		}
	}
	assert.equal(tables.multipliers.length, 6);
	assert.equal(tables.itemsByTier.length, 4);
});

test("there is a suggestion for every level and difficulty", opts, () => {
	const rand = seededRand(5);
	const yearOf = source => idx.sourceById.get(source.toLowerCase())?.edition;
	for (const [ruleset, source] of [["2014", "MM"], ["2024", "XMM"]]) {
		const pool = suggestionPool(monsters.filter(m => m.source === source), {ruleset, yearOf, xpOf: xpTable(tables)});
		assert.ok(pool.length > 300);
		for (let level = 1; level <= 20; level++) {
			for (const difficulty of RULES.difficulties[ruleset]) {
				const found = suggestEncounters({pool, levels: Array(4).fill(level), tables, ruleset, difficulty, rand});
				assert.ok(found.length >= 1, `${ruleset}, level ${level}, ${difficulty}`);
				for (const s of found) assert.equal(assess({levels: Array(4).fill(level), monsters: s.monsters, ruleset, tables}).rating, difficulty);
			}
		}
	}
});

test("loot fits a loot drop, and nearly every magic item is an item of the data", opts, () => {
	const rand = seededRand(9);
	let id = 0;
	let linked = 0;
	let all = 0;
	for (let i = 0; i < 800; i++) {
		const ruleset = i % 2 ? "2014" : "2024";
		const [cr, level] = [[2, 3], [7, 7], [13, 13], [20, 18]][i % 4];
		const base = {tables, ruleset, idx, rand};
		const loot = hoardLoot(base, {cr, level, theme: ruleset === "2024" ? THEMES[(i >> 3) % 4] : null});
		for (const x of [loot, carriedLoot(base, [{cr, count: 2}])]) parseDrop({name: "x", ...x}, {id: "d", version: 1, newId: () => `n${id++}`, isId: () => false});
		assert.ok(loot.coins.gp + loot.coins.sp + loot.coins.pp > 0);
		for (const e of loot.entries) {
			all++;
			if (e.key ? idx.items.has(e.key) || idx.baseitems.has(e.key) : e.variant && resolveItem(idx, {variant: e.variant, base: e.base})) linked++;
		}
	}
	assert.ok(all > 1000 && linked / all > 0.97, `${linked} of ${all}`);
});
