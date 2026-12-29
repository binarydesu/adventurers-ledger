// Ability prerequisites for multiclassing: the older data field and the primary ability of 2024 classes.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {multiclassRequirement, meetsRequirement, requirementText} from "../../shared/engine/multiclass.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const scores = (str, dex, wis = 10) => ({str, dex, con: 10, int: 10, wis, cha: 10});

test("older data: one of the abilities under \"or\" is enough, plain abilities are all needed", () => {
	const fighter = multiclassRequirement({multiclassing: {requirements: {or: [{str: 13, dex: 13}]}}});
	assert.equal(meetsRequirement(fighter, scores(13, 8)), true);
	assert.equal(meetsRequirement(fighter, scores(8, 13)), true);
	assert.equal(meetsRequirement(fighter, scores(12, 12)), false);
	assert.equal(requirementText(fighter), "STR 13 or DEX 13");
	const monk = multiclassRequirement({multiclassing: {requirements: {dex: 13, wis: 13}}});
	assert.equal(meetsRequirement(monk, scores(10, 14, 12)), false);
	assert.equal(meetsRequirement(monk, scores(10, 13, 13)), true);
	assert.equal(requirementText(monk), "DEX 13 & WIS 13");
});

test("2024 data: the primary ability needs 13; one entry needs all its abilities, two entries are a choice", () => {
	const monk = multiclassRequirement({primaryAbility: [{dex: true, wis: true}]});
	assert.equal(meetsRequirement(monk, scores(18, 12, 18)), false);
	assert.equal(meetsRequirement(monk, scores(8, 13, 13)), true);
	assert.equal(requirementText(monk), "DEX 13 & WIS 13");
	const fighter = multiclassRequirement({primaryAbility: [{str: true}, {dex: true}]});
	assert.equal(meetsRequirement(fighter, scores(8, 13)), true);
	assert.equal(meetsRequirement(fighter, scores(12, 12)), false);
	assert.equal(requirementText(fighter), "STR 13 or DEX 13");
});

test("a class without both has no prerequisite; strange data does not break the check", () => {
	for (const cls of [null, {}, {primaryAbility: "str"}, {primaryAbility: [{}]}, {multiclassing: {requirements: {}}}, {primaryAbility: [{toString: true}]}]) {
		assert.equal(multiclassRequirement(cls), null, JSON.stringify(cls));
	}
	assert.equal(meetsRequirement(null, scores(1, 1)), true);
	assert.equal(requirementText(null), "");
});

test("a character gets the warning from the primary ability when the data has no other field", () => {
	// This file runs in its own process, so a change of the index stays here.
	for (const key of ["fighter|tst", "wizard|tst"]) delete idx.classes.get(key).multiclassing.requirements;
	const warned = base => evaluate({...newCharacter({ruleset: "2024"}), abilities: {method: "manual", base}, levels: [{class: "fighter|tst"}, {class: "wizard|tst"}]}, idx)
		.warnings.filter(w => w.key === "warn.multiclassPrereq").map(w => w.params.cls).sort();
	assert.deepEqual(warned({str: 8, dex: 8, con: 10, int: 12, wis: 10, cha: 10}), ["Fighter", "Wizard"]);
	assert.deepEqual(warned({str: 8, dex: 13, con: 10, int: 13, wis: 10, cha: 10}), []);
});
