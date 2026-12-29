// The species and the background, through the interface of their modules.
import {test} from "node:test";
import assert from "node:assert/strict";
import {createIndex} from "../../shared/engine/data-index.js";
import {addBackground, addCreationLanguages} from "../../shared/engine/collect/background.js";
import {addSpecies} from "../../shared/engine/collect/species.js";
import {collectorsFor} from "../helpers/collectors.mjs";

const idx = createIndex({
	sources: [{id: "HB", edition: "2014"}],
	race: [{
		name: "Moss Folk", source: "HB", size: ["S", "M"], speed: 25, ability: [{wis: 2}], darkvision: 60,
		entries: [{name: "Age", entries: ["Old."]}, {name: "Green Skin", entries: ["You are green."]}],
	}],
	background: [
		{name: "Gardener", source: "HB", skillProficiencies: [{nature: true}], entries: [{name: "Feature: Free Seeds", entries: ["You have seeds."]}]},
	],
});
const collected = (char = {}) => collectorsFor({ruleset: "2014", ...char}, idx);
const byRules = add => ["2014", "2024"].map(ruleset => add(ruleset));

test("without a species and a background, the steps of the builder are open", () => {
	const all = collected();
	assert.deepEqual([addSpecies(all), addBackground(all)], [{species: null, size: null}, null]);
	assert.equal(all.decisions.countOpen().pendingChoices, 2);
});

test("a species gives its size, speed, senses and traits, and its increases only in the 2014 rules", () => {
	const results = byRules(ruleset => {
		const all = collected({ruleset, species: {key: "moss folk|hb"}, choices: {"species:size": ["S"]}});
		const {species, size} = addSpecies(all);
		return [species.name, size, all.values.speed.walk, [...all.values.senses], all.features.all.map(f => f.name), all.increases.all.length];
	});
	const common = ["Moss Folk", "S", 25, [["darkvision", 60]], ["Green Skin"]];
	assert.deepEqual(results, [[...common, 1], [...common, 0]]);
});

test("an older background gives three increases and an Origin feat in the 2024 rules", () => {
	const results = byRules(ruleset => {
		const all = collected({ruleset, background: {key: "gardener|hb", customName: "Farmer"}});
		assert.equal(addBackground(all).name, "Gardener");
		assert.deepEqual([[...all.proficiencies.skills.keys()], all.features.all.map(f => [f.name, f.origin.name])], [["nature"], [["Free Seeds", "Farmer"]]]);
		return [all.decisions.choices.some(c => c.id.startsWith("bg:ability")), all.featQueue.waiting.length];
	});
	assert.deepEqual(results, [[false, 0], [true, 1]]);
});

test("only a character of the 2024 rules chooses two languages at the start", () => {
	const results = byRules(ruleset => {
		const all = collected({ruleset});
		addCreationLanguages(all);
		return [[...all.proficiencies.languages], all.decisions.choices.map(c => [c.id, c.count])];
	});
	assert.deepEqual(results, [[[], []], [["common"], [["origin:languages", 2]]]]);
});
