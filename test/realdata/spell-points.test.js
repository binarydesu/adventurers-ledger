// The variant "spell points": the formula gives the numbers of the rule text, for each class and each level.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import fs from "node:fs/promises";
import path from "node:path";
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {pointCost} from "../../shared/engine/spell-points.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};

test("the pool, the highest slot and the costs are those of the rule", opts, async () => {
	const rule = JSON.parse(await fs.readFile(path.join(dir, "data", "variantrules.json"), "utf8")).variantrule.find(r => r.name === "Spell Points");
	const [costs, levels] = rule.entries.filter(e => e.type === "table").map(e => e.rows);
	assert.deepEqual(costs.map(([level]) => pointCost(parseInt(level, 10))), costs.map(([, cost]) => cost));

	const idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
	const sourcePolicy = {mode: "all", list: [], variants: {spells: "points"}};
	const problems = [];
	const seen = new Set();
	const check = (name, progression, ruleset, extra, cls) => {
		const share = {"full": 1, "1/2": 2, "artificer": 2, "1/3": 3}[progression];
		if (!share) return;
		seen.add(`${progression} ${ruleset}`);
		for (let level = 1; level <= 20; level++) {
			const {points, slots} = evaluate({...newCharacter({ruleset, name: "A"}), levels: Array(level).fill({class: cls, hp: null}), ...extra}, idx, {sourcePolicy}).sheet.spellcasting;
			// A caster without slots at this level has no points. The others round up, as their own table of slots does.
			const row = slots.some(n => n) ? levels[Math.ceil(level / share) - 1] : null;
			const [max, highest] = [points?.max ?? null, points?.level ?? null];
			if (max !== (row ? row[1] : null) || highest !== (row ? parseInt(row[2], 10) : null)) problems.push(`${name} ${level}: ${max} points, level ${highest}, not ${row}`);
		}
	};
	const editionOf = cls => (cls.edition === "one" ? "2024" : "2014");
	for (const [key, cls] of idx.classes) check(key, cls.casterProgression, editionOf(cls), {}, key);
	for (const [key, sc] of idx.subclasses) {
		const cls = key.split("|").slice(0, 2).join("|");
		if (sc.casterProgression && idx.classes.has(cls)) check(key, sc.casterProgression, editionOf(idx.classes.get(cls)), {subclasses: {[cls]: key}}, cls);
	}
	for (const kind of ["full 2014", "full 2024", "1/2 2014", "artificer 2024", "1/3 2014", "1/3 2024"]) assert.ok(seen.has(kind), `no caster of the kind ${kind}`);
	assert.deepEqual(problems, []);
});
