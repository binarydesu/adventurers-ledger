// Pools that an optional feature opens. Each one belongs to its feature, not to the place of the feature in a list.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {answer, pick} from "../../shared/engine/decisions.js";
import {atLevel} from "../../shared/engine/plan.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";

const opens = (name, type, n = 1) => [{name, featureType: [type], progression: {"*": n}}];
const TOP = "opt:fighter|tst:top";
const SIDE = "opt:fighter|tst:side";
const sub = key => `opt:optf|${key}:sub`;

/** The fixtures with two Pools of the fighter. "Alpha", "Beta" and two entries with other letters open a Pool "Sub". */
async function nestedIndex () {
	const data = JSON.parse((await fixtureIndex()).res.json);
	data.class.find(c => c.name === "Fighter").optionalfeatureProgression = [
		{name: "Top", featureType: ["T1"], progression: {1: 2, 5: 3}},
		{name: "Side", featureType: ["T1", "T2"], progression: {1: 1}},
	];
	const entry = (name, type, more = {}) => ({name, source: "TST", featureType: [type], entries: [], ...more});
	const opener = (name, type) => entry(name, type, {optionalfeatureProgression: opens("Sub", "S")});
	data.optionalfeature.push(opener("Alpha", "T1"), opener("Beta", "T1"), opener("Йод", "T1"), opener("Щит", "T1"), opener("Gamma", "T2"), entry("One", "S"), entry("Two", "S"), entry("Three", "S"));
	return createIndex(data);
}

const fighter = (pools, level = 1) => ({...newCharacter({ruleset: "2024", name: "A"}), levels: Array.from({length: level}, () => ({class: "fighter|tst", hp: null})), pools});
const nested = res => res.pools.filter(p => p.id.startsWith("opt:optf|"));
const valuesOf = res => nested(res).map(p => [p.origin.name, p.value]);

test("a feature keeps its Answer when the player removes the feature before it", async () => {
	const idx = await nestedIndex();
	let char = fighter({[TOP]: ["alpha|tst", "beta|tst"]});
	for (const [name, value] of [["Alpha", "one|tst"], ["Beta", "two|tst"]]) char = answer(char, idx, nested(evaluate(char, idx)).find(p => p.origin.name === name).id, [value]).char;
	assert.deepEqual(valuesOf(evaluate(char, idx)), [["Alpha", ["one|tst"]], ["Beta", ["two|tst"]]]);
	const {result} = answer(char, idx, TOP, ["beta|tst"]);
	assert.deepEqual(valuesOf(result), [["Beta", ["two|tst"]]]);
	assert.deepEqual(result.features.map(f => f.name).filter(n => ["One", "Two"].includes(n)), ["Two"]);
});

test("features from different Pools have Pools of their own", async () => {
	const idx = await nestedIndex();
	const res = evaluate(fighter({[TOP]: ["alpha|tst"], [SIDE]: ["gamma|tst"], [sub("alpha|tst")]: ["one|tst"], [sub("gamma|tst")]: ["two|tst"]}), idx);
	assert.deepEqual(nested(res).map(p => [p.id, p.limit, p.value]), [[sub("alpha|tst"), 1, ["one|tst"]], [sub("gamma|tst"), 1, ["two|tst"]]]);
	const other = evaluate(fighter({[TOP]: ["йод|tst", "щит|tst"]}), idx);
	assert.equal(new Set(nested(other).map(p => p.id)).size, 2, "names without Latin letters differ too");
});

test("a feature that the player takes in two Pools opens its Pool once", async () => {
	const idx = await nestedIndex();
	const res = evaluate(fighter({[TOP]: ["beta|tst", "alpha|tst"], [SIDE]: ["alpha|tst"], [sub("alpha|tst")]: ["one|tst"]}), idx);
	assert.deepEqual(nested(res).map(p => [p.id, p.limit, p.value, p.missing]), [[sub("beta|tst"), 1, [], true], [sub("alpha|tst"), 1, ["one|tst"], false]]);
});

test("an Answer with the old id stays stored and does nothing", async () => {
	const idx = await nestedIndex();
	const pools = {[TOP]: ["alpha|tst"], "opt:optf|0:sub": ["one|tst"]};
	const char = validateCharacter(fighter(pools));
	assert.deepEqual(char.pools, pools);
	const res = evaluate(char, idx);
	const clean = evaluate({...char, pools: {[TOP]: ["alpha|tst"]}}, idx);
	assert.deepEqual(res, clean, "the old Answer changes nothing on the sheet and gives no warning");
	assert.deepEqual(nested(res).map(p => [p.value, p.missing]), [[[], true]], "the player answers again");
	const next = answer(char, idx, sub("alpha|tst"), ["two|tst"]);
	assert.deepEqual(valuesOf(next.result), [["Alpha", ["two|tst"]]]);
	assert.deepEqual(validateCharacter(next.char).pools, next.char.pools, "the new id can be saved");
});

test("a new class removes the Answers of the nested Pools", async () => {
	const idx = await nestedIndex();
	const char = fighter({[TOP]: ["alpha|tst", "beta|tst"], [sub("alpha|tst")]: ["one|tst"], [sub("beta|tst")]: ["two|tst"]});
	assert.deepEqual(pick(char, idx, "class", "wizard|tst").char.pools, {});
});

test("the plan of a later level keeps each Answer with its feature", async () => {
	const idx = await nestedIndex();
	const plan = {levels: fighter({}, 5).levels, choices: {}, subclasses: {}, pools: {[TOP]: [null, null, "beta|tst"], [sub("beta|tst")]: ["two|tst"]}};
	const char = {...fighter({[TOP]: ["alpha|tst"], [sub("alpha|tst")]: ["one|tst"]}), plan};
	const {result} = atLevel(char, idx, 5, evaluate(char, idx));
	assert.deepEqual(valuesOf(result), [["Alpha", ["one|tst"]], ["Beta", ["two|tst"]]]);
});
