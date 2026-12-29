// Feats that a homebrew subclass gives at a level before the player chooses the subclass.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {newCharacter} from "../../shared/character.js";

/** The feat Choices of the subclass "Gifted" of the fighter, who chooses it at level 3. */
async function feats (featProgression, level = 6) {
	const data = JSON.parse((await fixtureIndex()).res.json);
	data.subclass.push({name: "Gifted", shortName: "Gifted", source: "TST", className: "Fighter", classSource: "TST", subclassFeatures: [], featProgression});
	const res = evaluate({...newCharacter({ruleset: "2024", name: "Feats"}), levels: Array.from({length: level}, () => ({class: "fighter|tst", hp: null})), subclasses: {"fighter|tst": "fighter|tst|gifted|tst"}}, createIndex(data));
	return res.choices.filter(c => c.id.includes(":sub:fp:")).map(c => c.id);
}
const gift = (progression, name = "Gift") => ({name, category: ["G"], progression});

test("a feat of a level before the subclass comes with the subclass", async () => {
	assert.deepEqual(await feats([gift({1: 1})]), ["L3:sub:fp:gift:0"]);
	assert.deepEqual(await feats([gift({1: 1})], 2), [], "no subclass yet");
	assert.deepEqual(await feats([gift({2: 1})], 3), ["L3:sub:fp:gift:0"]);
});

test("a feat at the level of the subclass or later has the same id as before", async () => {
	assert.deepEqual(await feats([gift({3: 1})]), ["L3:sub:fp:gift:0"]);
	assert.deepEqual(await feats([gift({3: 1, 5: 2})]), ["L3:sub:fp:gift:0", "L5:sub:fp:gift:0"]);
	assert.deepEqual(await feats([gift({1: 1}), gift({3: 1}, "Boon"), gift({5: 1}, "Late")]), ["L3:sub:fp:boon:0", "L3:sub:fp:gift:0", "L5:sub:fp:late:0"]);
});

test("feats of two early levels are two Choices with different ids", async () => {
	assert.deepEqual(await feats([gift({1: 1, 2: 2})]), ["L3:sub:fp:gift:0", "L3:sub:fp:gift:1"]);
	assert.deepEqual(await feats([gift({1: 1}), gift({2: 1}), gift({3: 1})]), ["L3:sub:fp:gift:0", "L3:sub:fp:gift:1", "L3:sub:fp:gift:2"], "three entries with one name");
});
