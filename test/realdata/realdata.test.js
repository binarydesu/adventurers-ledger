// Optional checks against a real 5etools copy. The data never becomes part of this repository.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
// Without FIVETOOLS_DIR every test is skipped.
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex, classKey} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {bagWeightLimit} from "../../shared/engine/bags.js";
import {availableOptions} from "../../shared/engine/randomize.js";
import {randomCharacter} from "../../shared/engine/random-character.js";
import {open} from "../../shared/engine/decisions.js";
import {validateCharacter} from "../../shared/character.js";
import {seededRand} from "../helpers/helpers.mjs";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
// Sources with structures the builder does not support yet (non-standard classes).
const POLICY = {mode: "blacklist", list: ["WoW", "ICC", "UATheMysticClass"]};

let idx;
const describe = (c, r) => `${c.ruleset} ${r.sheet.species?.name} ${r.sheet.classes.map(x => `${x.name} ${x.level}`).join("/")}: `
	+ open(r).map(x => x.id).join(", ");

test("the compendium builds from real data", opts, async () => {
	const c = await buildCompendium(new DataLoader({dir}), []);
	idx = createIndex(JSON.parse(c.json));
	assert.ok(c.warnings.length < 25, c.warnings.slice(0, 10).join("\n"));
	// A finding here means that 5etools has something new, or that its format has changed: teach it to data-check/fields.js.
	assert.deepEqual(c.report.official.rows.map(r => `${r.code} ${r.kind} ${r.field} ${r.value || ""} (${r.names.join(", ")})`), []);
	assert.ok(idx.classes.size >= 13 && idx.spells.size > 300 && c.monsterIndex.length > 500);
});

test("every source has a readable name, and the core books have the short names of the site", opts, () => {
	const short = id => idx.sourceById.get(id).abbreviation;
	assert.deepEqual([short("phb"), short("xphb"), short("xdmg"), short("xge")], ["PHB'14", "PHB'24", "DMG'24", null]);
	assert.deepEqual([...idx.sourceById.values()].filter(s => s.name === s.id || /[${}]/.test(s.name)).map(s => s.id), []);
});

test("a random caster does not get the same spell from two lists", opts, () => {
	const rand = seededRand(24);
	const twice = [];
	for (const key of ["wizard|xphb", "bard|xphb", "warlock|xphb", "sorcerer|phb", "druid|phb"]) for (let i = 0; i < 6; i++) {
		const char = randomCharacter(idx, {ruleset: key.endsWith("|phb") ? "2014" : "2024", level: 5, classKey: key, sourcePolicy: POLICY, rand});
		const result = evaluate(char, idx);
		// The prepared spells of a wizard are also in the spellbook, so only the other lists count.
		const picks = [...result.choices, ...result.pools].filter(d => d.kind === "spell" && !d.id.endsWith(":prepared")).flatMap(d => d.value ?? []);
		if (new Set(picks).size !== picks.length) twice.push(`${key} ${char.species.key}`);
	}
	assert.deepEqual(twice, []);
});

test("the build keeps the capacity of every container, and the weight limits read from it", opts, async () => {
	const loader = new DataLoader({dir});
	const [items, base] = await Promise.all([loader.loadJson("items.json"), loader.loadJson("items-base.json")]);
	const raw = [...items.item, ...(items.itemGroup || []), ...base.baseitem].filter(it => it.containerCapacity);
	assert.ok(raw.length > 15, `only ${raw.length} containers in the files`);
	for (const it of raw) {
		const key = `${it.name}|${it.source}`.toLowerCase();
		const built = idx.items.get(key) || idx.baseitems.get(key);
		assert.deepEqual(built?.containerCapacity, it.containerCapacity, key);
		// A weight is a list with one number for each compartment. Another shape would show no limit.
		if (it.containerCapacity.weight) assert.ok(bagWeightLimit(built) > 0, `${key}: ${JSON.stringify(it.containerCapacity)}`);
		else assert.equal(bagWeightLimit(built), null, key);
	}
});

for (const ruleset of ["2014", "2024"]) {
	test(`random ${ruleset} characters at every level are complete and valid`, opts, () => {
		const rand = seededRand(ruleset === "2024" ? 2024 : 2014);
		for (let i = 0; i < 200; i++) {
			const c = randomCharacter(idx, {ruleset, level: 1 + (i % 20), sourcePolicy: POLICY, rand});
			validateCharacter(c);
			const r = evaluate(c, idx, {sourcePolicy: POLICY});
			assert.equal(r.pending, 0, describe(c, r));
			assert.ok(r.sheet.hp.max > 0 && r.sheet.ac.value >= 10, describe(c, r));
		}
	});

	test(`every ${ruleset} class reaches level 20 with all decisions made`, opts, () => {
		const {classes} = availableOptions(idx, ruleset, POLICY);
		assert.ok(classes.length >= 12);
		for (const cls of classes) {
			const c = randomCharacter(idx, {ruleset, classKey: classKey(cls), level: 20, sourcePolicy: POLICY, rand: seededRand(20)});
			const r = evaluate(c, idx, {sourcePolicy: POLICY});
			assert.equal(r.pending, 0, describe(c, r));
			assert.equal(r.sheet.classes.reduce((a, x) => a + x.level, 0), 20);
		}
	});
}

test("a subclass and an option give their feats by level", opts, () => {
	const levels = (cls, n) => Array.from({length: n}, () => ({class: cls, hp: 5}));
	const champion = level => evaluate({ruleset: "2024", levels: levels("fighter|xphb", level), subclasses: {"fighter|xphb": [...idx.subclasses].find(([, s]) => s.shortName === "Champion" && s.source === "XPHB")[0]}}, idx).choices.filter(c => /:fp:fighting-style:/.test(c.id)).length;
	assert.deepEqual([champion(6), champion(7)], [1, 2]);
	const warlock = {ruleset: "2024", levels: levels("warlock|xphb", 2)};
	const pool = evaluate(warlock, idx).pools.find(p => p.types?.includes("EI"));
	const r = evaluate({...warlock, pools: {[pool.id]: ["lessons of the first ones|xphb"]}}, idx);
	assert.ok(r.choices.some(c => c.id.endsWith(":fp:origin-feat:0") && c.options.length > 5));
});
