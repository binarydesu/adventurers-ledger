// The sidekick classes of the data: what the app reads from their texts, and twenty levels for each of them.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {missingSpells} from "../../shared/npc/sidekick-data.js";
import {npcFromStat, npcStat} from "../../shared/npc/npc.js";
import {levelPlan, recommendedSpells, sidekickClass, sidekickClasses, takeBack, takeSteps} from "../../shared/npc/sidekick.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let idx;
let weak;

test("load data", opts, async () => {
	const res = await buildCompendium(new DataLoader({dir}), []);
	idx = createIndex(JSON.parse(res.json));
	weak = res.monsterStats.filter(stat => stat.crNum <= 0.5 && idx.sourceById.get(stat.source.toLowerCase())?.group === "core").map(stat => npcFromStat(stat, {ruleset: "2014"}));
	assert.equal(sidekickClasses(idx).length, 3);
	assert.ok(weak.length > 100);
});

test("the app reads each choice of the classes", opts, () => {
	for (const {key} of sidekickClasses(idx)) {
		const cls = sidekickClass(idx, key);
		const plans = Array.from({length: 20}, (_, i) => levelPlan(idx, cls, i + 1));
		const count = kind => plans.flatMap(p => p.decisions).filter(d => d.kind === kind).reduce((sum, d) => sum + d.count, 0);
		assert.ok(count("saves") >= 1 && count("skills") >= 2 && count("scores") >= 10, key);
		// A feature that says "choose" or "of your choice" has a decision. Tools are not a part of a stat block.
		for (const plan of plans) for (const [i, f] of plan.features.entries()) if (/\bchoose|of your choice/i.test(JSON.stringify(f.entries))) assert.ok(plan.decisions.some(d => d.feature === i), `${key} ${plan.level}`);
	}
});

test("a weak monster gets twenty levels of each class and gives them back", opts, () => {
	const plain = npc => JSON.stringify({...npc, action: npc.action.map(x => (x.attack ? {...x, attack: {...x.attack, ability: undefined}} : x))});
	for (const {key} of sidekickClasses(idx)) {
		const cls = sidekickClass(idx, key);
		for (const npc of weak.slice(0, 150)) {
			// The first answer that each decision allows.
			let now = npc;
			for (let to = 1; to <= 20; to++) {
				const [{decisions, attacks}] = takeSteps(now, {idx, cls, to}).steps;
				const answers = {levels: {[to]: Object.fromEntries(decisions.map(d => [d.id, d.from.slice(0, d.count)]))}};
				answers.attacks = Object.fromEntries((attacks.length ? attacks : takeSteps(now, {idx, cls, to, answers}).steps[0].attacks).map(x => [x.key, "str"]));
				now = takeSteps(now, {idx, cls, to, answers}).npc;
			}
			assert.deepEqual([now.pb, now.sidekick.levels.length, npcStat(now).traits.length > npc.trait.length], [6, 20, true], npc.name);
			while (now.sidekick) now = takeBack(now).npc;
			assert.deepEqual(JSON.parse(plain(now)), JSON.parse(plain(npc)), npc.name);
		}
	}
});

test("each role of a class that casts spells brings its recommended spells in both rules versions", opts, () => {
	const caster = sidekickClasses(idx).map(c => sidekickClass(idx, c.key)).find(c => levelPlan(idx, c, 1).cast);
	const role = levelPlan(idx, caster, 1).decisions.find(d => d.kind === "role");
	assert.equal(role.from.length, 3);
	for (const name of role.from) for (const [ruleset, source] of [["2014", "PHB"], ["2024", "XPHB"]]) {
		const {npc} = takeSteps({...weak[0], ruleset}, {idx, cls: caster, to: 1, answers: {levels: {1: {[role.id]: [name]}}}});
		assert.deepEqual([missingSpells(npc), npc.sidekick.spells.map(s => s.source)], [{cantrips: 0, spells: 0}, [source, source, source]], name);
		assert.deepEqual(recommendedSpells(idx, npc), []);
	}
});
