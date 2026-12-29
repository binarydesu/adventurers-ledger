// The experience points of each level and the plan for later levels, against a real 5etools copy.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {fill, open} from "../../shared/engine/decisions.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {atLevel, planAnswers, planClass, takePlan} from "../../shared/engine/plan.js";
import {areSteps} from "../../shared/leveling.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";
import {seededRand} from "../helpers/helpers.mjs";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let idx;

test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

test("the points of all levels are there for both rules versions", opts, () => {
	for (const ruleset of ["2014", "2024"]) assert.ok(areSteps(idx.levelXp[ruleset]), ruleset);
});

test("a plan for each class gives at the level-ups what the player planned", opts, () => {
	for (const cls of [...idx.classes.keys()].filter(k => k.endsWith("|xphb"))) {
		const rand = seededRand(7);
		let char = fill({...newCharacter({ruleset: "2024", name: "P"}), levels: [{class: cls, hp: null}]}, idx, {rand}).char;
		const now = evaluate(char, idx);
		for (let level = 2; level <= 6; level++) {
			char = planClass(char, level, cls);
			const shown = atLevel(char, idx, level, now);
			char = planAnswers(char, shown, fill(shown.char, idx, {rand}).char);
			assert.equal(open(atLevel(char, idx, level, now).result).length, 0, `${cls} ${level}: the plan has every decision`);
		}
		char = validateCharacter(char);
		const goal = atLevel(char, idx, 6, now).result;
		for (let level = 2; level <= 6; level++) {
			const before = evaluate(char, idx);
			const res = takePlan({...char, levels: [...char.levels, {class: cls, hp: null}]}, idx, before);
			assert.deepEqual(res.lost, [], `${cls} ${level}`);
			assert.deepEqual(open(res.result).map(d => d.id), [], `${cls} ${level}`);
			char = res.char;
		}
		assert.equal("plan" in char, false);
		const result = evaluate(char, idx);
		assert.deepEqual([...result.choices, ...result.pools].map(d => [d.id, d.value]), [...goal.choices, ...goal.pools].map(d => [d.id, d.value]), cls);
	}
});
