// Optional features from the part "From your DM". They open their own Pool and their feat choice, like the options of a class.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {checkData} from "../../shared/engine/data-check.js";
import {newCharacter} from "../../shared/character.js";

const opens = (name, ...types) => [{name, featureType: types, progression: {"*": 1}}];
const gives = (name, category) => [{name, category: [category], progression: {"*": 1}}];
const fighter = (pools, choices = {}, more = {}) => ({...newCharacter({ruleset: "2024", name: "A"}), levels: [{class: "fighter|tst", hp: null}], pools, choices, ...more});

let idx;
before(async () => {
	const data = JSON.parse((await fixtureIndex()).res.json);
	data.class.find(c => c.name === "Fighter").optionalfeatureProgression = [{name: "Top", featureType: ["T1"], progression: Array(20).fill(1)}];
	const add = (name, type, fields) => data.optionalfeature.push({name, source: "TST", featureType: [type], entries: [], ...fields});
	add("Opener", "T1", {optionalfeatureProgression: opens("Sub", "EI")});
	add("Giver", "T1", {featProgression: gives("Gift", "O"), skillProficiencies: [{any: 1}]});
	add("Outer", "T2", {optionalfeatureProgression: opens("Middle", "T3")});
	add("Middle", "T3", {optionalfeatureProgression: opens("Inner", "EI", "T4"), featProgression: gives("Gift", "O")});
	add("Selfish", "T4", {optionalfeatureProgression: opens("Again", "T4", "T5"), featProgression: gives("Gift", "LP")});
	add("Other", "T5", {optionalfeatureProgression: opens("Back", "T4", "T5")});
	data.feat.push({name: "Loop", source: "TST", category: "LP", optionalfeatureProgression: opens("Loop Pool", "T4", "T5"), entries: []});
	idx = createIndex(data);
});

const pool = (res, id) => res.pools.filter(p => p.id === id).map(p => [p.value, p.missing]);
const count = (res, name) => res.features.filter(f => f.name === name).length;
const eachIdOnce = res => { for (const list of [res.choices, res.pools]) assert.equal(new Set(list.map(d => d.id)).size, list.length); };

test("an option from the DM opens its Pool, and the stored Answer counts", () => {
	const id = "opt:optf|opener|tst:sub";
	const empty = evaluate(fighter({"extra:options": ["opener|tst"]}), idx);
	assert.deepEqual(pool(empty, id), [[[], true]]);
	assert.equal(empty.pendingPools, evaluate(fighter({}), idx).pendingPools + 1, "it is an Open decision");
	const full = evaluate(fighter({"extra:options": ["opener|tst"], [id]: ["test invocation|tst"]}), idx);
	assert.deepEqual(pool(full, id), [[["test invocation|tst"], false]]);
	assert.deepEqual([count(full, "Opener"), count(full, "Test Invocation")], [1, 1]);
	assert.deepEqual(full.pools.find(p => p.id === id).origin.from, {type: "extra"});
});

test("an option from the DM opens its feat choice, and the feat of the stored Answer opens its Pool", () => {
	const id = "extra:giver-tst:fp:gift:0";
	const sub = "opt:feat|extra-giver-tst-fp-gift-0:test-invocations";
	const empty = evaluate(fighter({"extra:options": ["giver|tst"]}), idx);
	assert.deepEqual(empty.choices.filter(c => c.id === id).map(c => c.missing), [true]);
	assert.ok(!count(empty, "Initiate"));
	const full = evaluate(fighter({"extra:options": ["giver|tst"], [sub]: ["test invocation|tst"]}, {[id]: "initiate|tst"}), idx);
	assert.deepEqual(full.choices.filter(c => c.id === id).map(c => [c.value, c.missing]), [["initiate|tst", false]]);
	assert.deepEqual(pool(full, sub), [[["test invocation|tst"], false]]);
	assert.deepEqual(["Giver", "Initiate", "Test Invocation"].map(n => count(full, n)), [1, 1, 1]);
});

test("an option in the Pool of an option from the DM opens its own Pool and feat choice", () => {
	const pools = {"extra:options": ["outer|tst"], "opt:optf|outer|tst:middle": ["middle|tst"], "opt:optf|middle|tst:inner": ["test invocation|tst"]};
	const res = evaluate(fighter(pools, {"optf:middle-tst:fp:gift:0": "alert|tst"}), idx);
	assert.deepEqual(["Outer", "Middle", "Test Invocation", "Alert"].map(n => count(res, n)), [1, 1, 1, 1]);
	assert.equal(res.pools.filter(p => /^opt:optf/.test(p.id) && p.missing).length, 0);
	eachIdOnce(res);
});

test("an option that offers itself, and options and feats that open each other, end", () => {
	const pools = {
		"extra:options": ["selfish|tst"], "extra:feats": ["loop|tst"],
		"opt:optf|selfish|tst:again": ["selfish|tst"], "opt:optf|other|tst:back": ["selfish|tst"],
		"opt:feat|extra-loop-tst:loop-pool": ["other|tst"], "opt:feat|extra-selfish-tst-fp-gift-0:loop-pool": ["selfish|tst"],
	};
	const res = evaluate(fighter(pools, {"extra:selfish-tst:fp:gift:0": "loop|tst"}), idx);
	eachIdOnce(res);
	assert.deepEqual(["Selfish", "Other", "Loop"].map(n => count(res, n)), [1, 1, 2]);
	assert.ok(!res.pools.find(p => p.id === "opt:optf|selfish|tst:again").options.some(o => o.value === "selfish|tst"));
});

test("an option that comes twice counts once and gives no double ids", () => {
	const twice = fighter({"opt:fighter|tst:top": ["opener|tst"], "extra:options": ["opener|tst", "opener|tst"], "opt:optf|opener|tst:sub": ["test invocation|tst"]});
	const res = evaluate(twice, idx);
	eachIdOnce(res);
	assert.deepEqual([count(res, "Opener"), count(res, "Test Invocation")], [1, 1]);
	const dm = evaluate(fighter({"extra:options": ["giver|tst", "giver|tst", "opener|tst"]}), idx);
	eachIdOnce(dm);
	assert.deepEqual([count(dm, "Giver"), count(dm, "Opener")], [1, 1]);
	// The option moves from the DM to the class: the Pool keeps its id, so the Answer stays.
	const moved = evaluate(fighter({"extra:options": ["opener|tst"], "opt:optf|opener|tst:sub": ["test invocation|tst"]}), idx);
	assert.deepEqual(pool(moved, "opt:optf|opener|tst:sub"), pool(res, "opt:optf|opener|tst:sub"));
});

test("the ids and the order of all other Pools stay the same", () => {
	const ids = pools => evaluate(fighter({"opt:fighter|tst:top": ["opener|tst"], ...pools}), idx).pools.map(p => p.id).filter(id => /^(opt|extra):/.test(id));
	const before = ["opt:fighter|tst:top", "opt:optf|opener|tst:sub", "extra:options", "extra:feats"];
	assert.deepEqual(ids({}), before);
	assert.deepEqual(ids({"extra:options": ["test invocation|tst"]}), before);
	assert.deepEqual(ids({"extra:options": ["outer|tst"], "extra:feats": ["initiate|tst"]}), [...before, "opt:optf|outer|tst:middle", "opt:feat|extra-initiate-tst:test-invocations"]);
});

test("an option from the DM with wrong values does not stop the character after the data check", async () => {
	const base = (await fixtureIndex()).res.json;
	for (const odd of [5, "x", {}, [null], ["x"], [{}], [{name: "A", featureType: 5, category: 5, progression: {"*": 1}}], [{name: "A", progression: 5}]]) {
		const data = JSON.parse(base);
		data.optionalfeature.push({name: "Odd", source: "TST", featureType: ["T1"], entries: [], optionalfeatureProgression: odd, featProgression: odd});
		const res = evaluate(fighter({"extra:options": ["odd|tst"]}), createIndex({...data, ...checkData(data).lists}));
		assert.equal(count(res, "Odd"), 1, JSON.stringify(odd));
	}
});
