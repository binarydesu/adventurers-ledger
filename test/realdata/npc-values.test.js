// The computed values of an NPC against the monsters of the core books.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {npcFromStat, parseNpc} from "../../shared/npc/npc.js";
import {npcForm, npcOf} from "../../client/src/lib/npc-form.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let stats;
let core;

test("load data", opts, async () => {
	const res = await buildCompendium(new DataLoader({dir}), []);
	const idx = createIndex(JSON.parse(res.json));
	stats = res.monsterStats;
	core = stats.filter(stat => idx.sourceById.get(stat.source.toLowerCase())?.group === "core");
	assert.ok(core.length > 500);
});

test("nearly all monsters of the core books have the values that the app computes. A text for the hit points is no such value", opts, () => {
	const own = core.map(stat => npcFromStat(stat, {ruleset: "2024"})).filter(npc => npc.own.length && !npc.hp.special);
	assert.ok(own.length / core.length < 0.02, `${own.length} of ${core.length} have other values: ${own.slice(0, 20).map(npc => `${npc.name} (${npc.own})`).join(", ")}`);
});

test("a copy of each monster keeps its values, also through the form and without the fields of the app", opts, () => {
	for (const stat of stats) {
		const npc = npcFromStat(stat, {ruleset: "2014"});
		const where = `${stat.name}|${stat.source}`;
		const plain = v => String(v ?? "").replace(/[\s+]+/g, "");
		assert.deepEqual(Object.entries(npc.skill).map(([k, v]) => [k, plain(v)]), stat.skills.filter(([, v]) => v).map(([k, v]) => [k.toLowerCase(), plain(v)]), where);
		assert.deepEqual([npc.initiative, npc.passive, npc.hp.average, plain(npc.hp.formula)], [stat.initiative, stat.passive, stat.hp, plain(stat.hpFormula)], where);
		const form = npcForm(npc);
		assert.deepEqual(npcOf(form, npc, form), {npc, errors: {}}, where);
		const {pb: _pb, prof: _prof, own: _own, ...old} = npc;
		assert.deepEqual(parseNpc(old), npc, where);
	}
});
