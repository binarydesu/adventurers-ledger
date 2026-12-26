// The options that the rules let a player take more than once, against a real 5etools copy.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {answer} from "../../shared/engine/decisions.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let idx;

test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

const hero = (cls, ruleset, level) => ({...newCharacter({ruleset, name: "Again"}), levels: Array.from({length: level}, () => ({class: cls, hp: null}))});
const poolOf = (res, type) => res.pools.find(p => p.types?.includes(type));

test("the options with another pick in the same Pool are the ones whose text allows it", opts, () => {
	for (const [cls, ruleset, type, wanted] of [
		["warlock|xphb", "2024", "EI", ["Agonizing Blast", "Eldritch Spear", "Lessons of the First Ones", "Repelling Blast"]],
		["warlock|phb", "2014", "EI", []], ["artificer|tce", "2014", "AI", ["Replicate Magic Item"]], ["fighter|xphb", "2024", "MV:B", []],
	]) {
		const char = {...hero(cls, ruleset, 5), ...(type === "MV:B" ? {subclasses: {[cls]: `${cls}|battle master|xphb`}} : {})};
		const {id, options} = poolOf(evaluate(char, idx), type);
		const again = options.filter(o => answer(char, idx, id, [o.value]).result.pools.find(p => p.id === id).options.some(x => x.value === `${o.value}*2`));
		assert.deepEqual(again.map(o => o.label), wanted, cls);
	}
});

test("a warlock takes one invocation twice, and the first pick keeps its Answer", opts, () => {
	const lessons = "lessons of the first ones|xphb";
	const {id} = poolOf(evaluate(hero("warlock|xphb", "2024", 5), idx), "EI");
	const one = answer(hero("warlock|xphb", "2024", 5), idx, id, [lessons, "agonizing blast|xphb"]);
	const feats = res => res.choices.filter(c => c.id.startsWith("optf:lessons")).map(c => [c.id, c.value]);
	const [[first]] = feats(one.result);
	const set = answer(one.char, idx, first, "alert|xphb").char;
	const two = answer(set, idx, id, [lessons, "agonizing blast|xphb", `${lessons}*2`, "agonizing blast|xphb*2"]).result;
	assert.deepEqual(two.pools.find(p => p.id === id).value.length, 4);
	assert.deepEqual(feats(two).map(([, value]) => value), ["alert|xphb", null]);
	assert.equal(feats(two)[0][0], first);
	assert.ok(!two.warnings.some(w => w.params.code === "twice"));
});
