// Feats that come after the optional features: from the DM, and from an optional feature. Their Pools count too.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {newCharacter} from "../../shared/character.js";

const fighter = pools => ({...newCharacter({ruleset: "2024", name: "A"}), levels: [{class: "fighter|tst", hp: null}], pools});
const opens = (name, type) => [{name, featureType: [type], progression: {"*": 1}}];

/** The fixtures with more entries. The fighter opens the Pool "Top" with the option "Giver", and "Giver" gives a feat. */
async function moreIndex () {
	const data = JSON.parse((await fixtureIndex()).res.json);
	data.class.find(c => c.name === "Fighter").optionalfeatureProgression = [{name: "Top", featureType: ["T1"], progression: Array(20).fill(1)}];
	data.feat.push({name: "Ring", source: "TST", category: "RG", optionalfeatureProgression: opens("Ring Pool", "T1"), entries: []});
	data.optionalfeature.push(
		{name: "Giver", source: "TST", featureType: ["T1"], featProgression: [{name: "Gift", category: ["RG", "O"], progression: {"*": 1}}], skillProficiencies: [{any: 1}], entries: []},
		{name: "Plain", source: "TST", featureType: ["T1"], entries: []},
	);
	return createIndex(data);
}

const count = (res, name) => res.features.filter(f => f.name === name).length;

test("a feat from the DM opens its Pool, and the stored Answer counts", async () => {
	const {idx} = await fixtureIndex();
	const id = "opt:feat|extra-initiate-tst:test-invocations";
	const empty = evaluate(fighter({"extra:feats": ["initiate|tst"]}), idx);
	const pool = empty.pools.find(p => p.id === id);
	assert.deepEqual([pool?.params.name, pool?.limit, pool?.value, pool?.missing], ["Test Invocations", 1, [], true]);
	assert.equal(empty.pendingPools, evaluate(fighter({}), idx).pendingPools + 1, "it is an Open decision");
	const full = evaluate(fighter({"extra:feats": ["initiate|tst"], [id]: ["test invocation|tst"]}), idx);
	assert.deepEqual(full.pools.filter(p => p.id === id).map(p => [p.value, p.missing]), [[["test invocation|tst"], false]]);
	assert.deepEqual([count(full, "Initiate"), count(full, "Test Invocation")], [1, 1]);
});

test("a feat that an optional feature gives opens its Pool", async () => {
	const idx = await moreIndex();
	const id = "opt:feat|optf-giver-tst-fp-gift-0:test-invocations";
	const char = {...fighter({"opt:fighter|tst:top": ["giver|tst"], [id]: ["test invocation|tst"]}), choices: {"optf:giver-tst:fp:gift:0": "initiate|tst"}};
	const res = evaluate(char, idx);
	assert.deepEqual(res.pools.filter(p => p.id === id).map(p => [p.value, p.missing]), [[["test invocation|tst"], false]]);
	assert.deepEqual(["Giver", "Initiate", "Test Invocation"].map(n => count(res, n)), [1, 1, 1]);
	assert.equal(evaluate({...char, pools: {"opt:fighter|tst:top": ["giver|tst"]}}, idx).pools.find(p => p.id === id).missing, true);
});

test("a feat and an option that open each other end, and the character gets each of them once", async () => {
	const idx = await moreIndex();
	const outer = "opt:feat|extra-ring-tst:ring-pool";
	const inner = "opt:feat|optf-giver-tst-fp-gift-0:ring-pool";
	const choices = {"optf:giver-tst:fp:gift:0": "ring|tst", "optf:giver-tst:skill:0": ["arcana"]};
	const res = evaluate({...fighter({"extra:feats": ["ring|tst"], [outer]: ["giver|tst"], [inner]: ["giver|tst"]}), choices}, idx);
	assert.deepEqual([outer, inner].map(id => res.pools.filter(p => p.id === id).map(p => p.value)), [[["giver|tst"]], [[]]]);
	assert.ok(!res.pools.find(p => p.id === inner).options.some(o => o.value === "giver|tst"), "the character has this option");
	assert.equal(count(res, "Giver"), 1);
	for (const list of [res.choices, res.pools]) assert.equal(new Set(list.map(d => d.id)).size, list.length, "each id once");
	const plain = evaluate({...fighter({"extra:feats": ["ring|tst"], [outer]: ["giver|tst"], [inner]: ["plain|tst"]}), choices}, idx);
	assert.deepEqual(["Giver", "Plain", "Ring"].map(n => count(plain, n)), [1, 1, 2], "one Ring from the DM and one from Giver");
});

test("the ids and the order of all other Pools stay the same", async () => {
	const idx = await moreIndex();
	idx.optionalfeatures.get("plain|tst").optionalfeatureProgression = opens("Sub", "EI");
	const ids = pools => evaluate(fighter({"opt:fighter|tst:top": ["plain|tst"], ...pools}), idx).pools.map(p => p.id).filter(id => /^(opt|extra):/.test(id));
	const before = ["opt:fighter|tst:top", "opt:optf|plain|tst:sub", "extra:options", "extra:feats"];
	assert.deepEqual(ids({}), before);
	assert.deepEqual(ids({"extra:feats": ["alert|tst", "initiate|tst"]}), [...before, "opt:feat|extra-initiate-tst:test-invocations"]);
});
