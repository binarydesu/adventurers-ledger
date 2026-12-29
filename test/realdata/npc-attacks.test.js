// The attacks of the bestiary as the fields of an NPC: read, written again in both forms, and compared with the book.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {ATTACK_LISTS, NPC_LISTS, npcFromStat, npcStat} from "../../shared/npc/npc.js";
import {readAttack, writeAttack} from "../../shared/npc/npc-attack.js";
import {stripTags} from "../../shared/util.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let attacks;
let stats;

/** The facts of a sentence, read without the code of the app. */
function facts (text) {
	const clean = text.replace(/\s+/g, " ");
	return {
		toHit: Number(/\{@hit ([+-]?\d+)\}/.exec(clean)[1]),
		reach: /reach (\d+)/.exec(clean)?.[1] ?? null,
		range: /ranged? (\d+(?:\/\d+)?) ?f/.exec(clean)?.[1] ?? null,
		damage: [...clean.matchAll(/(\d+) \(\{@damage ([^}|]+)[^}]*\}\)(?: ([a-z]+))?/gi)].map(m => [m[1], m[2].replace(/ /g, ""), (m[3] || "").toLowerCase()]),
	};
}
const words = text => stripTags(text).replace(/\s+/g, " ").toLowerCase();

test("load data", opts, async () => {
	const res = await buildCompendium(new DataLoader({dir}), []);
	const idx = createIndex(JSON.parse(res.json));
	stats = res.monsterStats;
	attacks = stats.flatMap(stat => ATTACK_LISTS.flatMap(key => stat[NPC_LISTS[key]].filter(x => /\{@atkr? .*\{@hit /.test(JSON.stringify(x.entries))).map(x => {
		const source = idx.sourceById.get(stat.source.toLowerCase());
		return {where: `${stat.name}|${stat.source}: ${x.name}`, core: source?.group === "core", entries: x.entries, fields: readAttack(x.entries)};
	})));
});

test("nearly all attacks fit into the fields", opts, () => {
	for (const [name, list] of [["all books", attacks], ["core books", attacks.filter(x => x.core)]]) {
		assert.ok(list.length > 500, `${name}: ${list.length} attacks`);
		const share = list.filter(x => x.fields).length / list.length;
		assert.ok(share > 0.95, `${name}: only ${Math.round(share * 1000) / 10} of 100 attacks fit`);
	}
});

test("both forms of the sentence have the bonus, the reach, the range and the damage of the book", opts, () => {
	for (const {where, entries, fields} of attacks.filter(x => x.fields)) {
		for (const ruleset of ["2014", "2024"]) {
			const [sentence, ...more] = writeAttack(fields, ruleset);
			assert.deepEqual(facts(sentence), facts(entries[0]), `${where}, ${ruleset}`);
			assert.deepEqual(more, entries.slice(1), where);
		}
		const extra = words(typeof fields.extra[0] === "string" ? fields.extra[0] : "");
		assert.ok(words(entries[0]).endsWith(extra), `${where}: the text behind the damage`);
	}
});

test("a copy of each monster has the same stat block, apart from the way to write an attack", opts, () => {
	const other = [];
	for (const stat of stats) {
		const {k: _k, source: _source, hpSpecial: _hpSpecial, cr: _cr, ...copy} = npcStat(npcFromStat(stat, {ruleset: "2014"}));
		for (const [key, value] of Object.entries(copy)) {
			const [mine, book] = ["actions", "bonus", "reactions"].includes(key) ? [value, stat[key]].map(list => list.map(x => [x.name, readAttack(x.entries) || x.entries])) : key === "skills" ? [value, stat[key].map(([k, v]) => [k, /^\d/.test(v) ? `+${v}` : v])] : [value, stat[key]];
			if (JSON.stringify(mine) !== JSON.stringify(book)) other.push(`${stat.name}|${stat.source}: ${key}`);
		}
	}
	assert.deepEqual(other, []);
});
