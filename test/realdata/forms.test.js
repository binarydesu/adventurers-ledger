// A druid in a Wild Shape form, on real data. The expected values come from the stat blocks and the texts of the rules, by hand.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
const SCORES = {str: 8, dex: 14, con: 14, int: 10, wis: 18, cha: 10};

let idx;
let stats;
test("load data", opts, async () => {
	const built = await buildCompendium(new DataLoader({dir}), []);
	idx = createIndex(JSON.parse(built.json));
	stats = new Map(built.monsterStats.map(stat => [stat.k, stat]));
});

function druid (ruleset, level, form) {
	const [phb, mm] = ruleset === "2024" ? ["xphb", "xmm"] : ["phb", "mm"];
	const char = {
		...newCharacter({ruleset, name: "Druid"}), species: {key: `dwarf|${phb}`}, abilities: {method: "manual", base: SCORES},
		levels: Array.from({length: level}, () => ({class: `druid|${phb}`, hp: null})),
		subclasses: {[`druid|${phb}`]: `druid|${phb}|moon|${phb}`},
	};
	const stat = stats.get(`${form}|${mm}`);
	assert.ok(stat, form);
	return {own: evaluate(char, idx).sheet, inForm: evaluate(char, idx, {form: stat}).sheet};
}

test("2024: a druid of the Circle of the Moon as a brown bear", opts, () => {
	const {own, inForm} = druid("2024", 10, "brown bear");
	assert.deepEqual([inForm.ac.value, inForm.ac.label], [17, "Circle Forms"], "13 + 4 is better than 11");
	assert.deepEqual([inForm.scores.str, inForm.scores.dex, inForm.scores.con, inForm.scores.wis], [17, 12, 15, 18]);
	assert.equal(inForm.saves.con.total, 2 + 4, "Improved Circle Forms adds Wisdom");
	assert.equal(inForm.saves.wis.total, 4 + 4);
	assert.equal(inForm.skills.perception.total, 4 + 4, "the bear is proficient");
	assert.deepEqual([inForm.speed.walk, inForm.speed.climb, inForm.senses.darkvision], [40, 30, 60], "a dwarf sees 120 feet, and the bear 60");
	assert.deepEqual(own.formTempHp, {name: "Circle Forms", value: 30});
	assert.deepEqual(inForm.form.casts, ["Circle of the Moon Spells"]);
	assert.equal(inForm.hp.max, own.hp.max);
	assert.deepEqual([own.resist.includes("poison"), inForm.resist.includes("poison")], [true, false]);
});

test("2014: the same druid has the armor class of the bear, keeps the traits of the species and gains no temporary hit points", opts, () => {
	const {own, inForm} = druid("2014", 10, "brown bear");
	assert.deepEqual([inForm.ac.value, inForm.ac.label], [11, "Brown Bear"]);
	assert.deepEqual([inForm.scores.str, inForm.scores.dex, inForm.scores.con], [19, 10, 16]);
	assert.deepEqual([inForm.saves.con.total, inForm.skills.perception.total], [3, 8]);
	assert.deepEqual([inForm.speed.walk, inForm.speed.climb], [40, 30]);
	assert.equal(inForm.senses.darkvision, undefined, "special senses need a form that has them");
	assert.equal(own.formTempHp, undefined);
	assert.ok(inForm.resist.includes("poison"));
	assert.equal(druid("2014", 18, "brown bear").inForm.form.casts, "all");
});
