// A character that somebody made in the demo and saved to a file works with the full data: it is complete there, and its
// values are the same. The demo has the free rules (client/demo/srd), and some of its names are not the ones of the books.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {demoRules} from "../../client/demo/rules.mjs";
import {demoStart} from "../../client/demo/start.mjs";
import {buildCompendium} from "../../server/data/compendium.js";
import {DataLoader} from "../../server/data/loader.js";
import {validateCharacter} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {randomCharacter} from "../../shared/engine/random-character.js";
import {withBookNames} from "../../shared/engine/srd-names.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
const LEVELS = [1, 3, 6, 11, 20];
const RULES = demoRules();
let demo;
let real;

test("load data", opts, async () => {
	const loader = {
		loadJson: async file => (RULES[file] ? structuredClone(RULES[file]) : null),
		loadIndexed: async (folder, index = "index.json") => Object.values(RULES[`${folder}/${index}`] || {}).map(file => structuredClone(RULES[`${folder}/${file}`])),
		loadStyles: async () => null,
	};
	demo = createIndex((await buildCompendium(loader)).bundle);
	real = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

/** Always the same "random" numbers from 1 to n. */
function sameNumbers (seed) {
	let x = seed;
	return n => {
		x = (x * 48271) % 2147483647;
		return 1 + (x % n);
	};
}

/** What the roster does with a file: `importCharacterFile` in client/src/pages/Roster.jsx. */
const imported = char => withBookNames(validateCharacter(JSON.parse(JSON.stringify(char))), real);

const totals = entries => Object.fromEntries(Object.entries(entries).map(([key, {total, prof}]) => [key, [total, prof]]));
/** The numbers of a sheet, without the texts and the reasons. */
const valuesOf = ({sheet}) => ({
	hp: sheet.hp.max, ac: sheet.ac.value, initiative: sheet.initiative, speed: sheet.speed, scores: sheet.scores,
	saves: totals(sheet.saves), skills: totals(sheet.skills), attacks: sheet.attacks.map(a => [a.name, a.toHit, a.damage]),
	slots: sheet.spellcasting.slots, spells: sheet.spellcasting.classes.map(c => [c.classKey, c.dc, c.attack]),
});

for (const [ruleset, source] of [["2014", "PHB"], ["2024", "XPHB"]]) {
	test(`characters of the demo work with the full data, ${ruleset} rules`, opts, () => {
		const classes = [...demo.classes.values()].filter(c => c.source === source);
		assert.equal(classes.length, 12);
		for (const cls of classes) {
			for (const level of LEVELS) {
				const char = randomCharacter(demo, {ruleset, level, classKey: `${cls.name}|${source}`, rand: sameNumbers(level * 13)});
				const label = `${cls.name} ${level} (${ruleset})`;
				const moved = imported(char);
				const [before, after] = [evaluate(char, demo), evaluate(moved, real)];
				assert.deepEqual([after.pending, after.warnings.filter(w => w.key !== "warn.sameTwice")], [0, []], label);
				assert.deepEqual(valuesOf(after), valuesOf(before), label);
				for (const item of moved.inventory.filter(i => i.ref)) assert.ok(real.items.has(item.ref) || real.baseitems.has(item.ref), `${label}: ${item.ref}`);
			}
		}
	});
}

test("the two characters of the start of the demo work with the full data", opts, async () => {
	const heroes = (await demoStart(RULES)).filter(row => row.key.startsWith("characters/")).map(row => row.doc.data);
	assert.equal(heroes.length, 2);
	for (const char of heroes) {
		const after = evaluate(imported(char), real);
		assert.deepEqual([after.pending, after.warnings], [0, []], char.name);
		assert.deepEqual(valuesOf(after), valuesOf(evaluate(char, demo)), char.name);
	}
});
