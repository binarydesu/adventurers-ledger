// The step of the builder where a Decision stands, also behind a feat or an option of a feat.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {inOrder, isExtra, stepLabel, stepOf} from "../../client/src/lib/builder-steps.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {newCharacter} from "../../shared/character.js";

let idx;
before(async () => {
	const data = JSON.parse((await fixtureIndex()).res.json);
	const gift = (name, category) => ({featProgression: [{name, category: [category], progression: {"*": 1}}], entries: []});
	data.class.find(c => c.name === "Fighter").optionalfeatureProgression = [{name: "Top", featureType: ["T1"], progression: Array(20).fill(1)}];
	data.optionalfeature.push({name: "Giver", source: "TST", featureType: ["T1"], ...gift("Gift", "G1")});
	data.feat.push({name: "Outer", source: "TST", category: "G1", ...gift("Inner", "G2")}, {name: "Inner", source: "TST", category: "G2", skillProficiencies: [{any: 1}], entries: []});
	data.race.push({name: "Giftling", source: "TST", edition: "one", size: ["M"], speed: 30, feats: [{anyFromCategory: {category: ["G1"], count: 1}}], entries: []});
	idx = createIndex(data);
});

const hero = (pools, choices, species = "testling|tst") => ({...newCharacter({ruleset: "2024", name: "A"}), species: {key: species}, levels: [{class: "fighter|tst", hp: null}], pools, choices});
/** [step, from the DM] of each Decision whose id ends so. */
const places = (char, end) => evaluate(char, idx).choices.filter(c => end.test(c.id)).map(c => [stepOf(c), isExtra(c)]);

test("a choice behind an option from the DM and two feats is from the DM", () => {
	const gift = "extra:giver-tst:fp:gift:0";
	const inner = `feat:${gift}:fp:inner:0`;
	const char = hero({"extra:options": ["giver|tst"]}, {[gift]: "outer|tst", [inner]: "inner|tst"});
	for (const end of [/^extra:.*gift:0$/, /inner:0$/, /inner:0:skill:0$/]) assert.deepEqual(places(char, end), [["spells", true]], String(end));
});

test("the same choices behind an option of the class stay beside the options", () => {
	const gift = "optf:giver-tst:fp:gift:0";
	const char = hero({"opt:fighter|tst:top": ["giver|tst"]}, {[gift]: "outer|tst", [`feat:${gift}:fp:inner:0`]: "inner|tst"});
	for (const end of [/^optf:.*gift:0$/, /inner:0$/, /inner:0:skill:0$/]) assert.deepEqual(places(char, end), [["spells", false]], String(end));
});

test("the choices of a species stay in its step, also behind two feats", () => {
	const char = hero({}, {"species:feat:0": "outer|tst", "feat:species:feat:0:fp:inner:0": "inner|tst"}, "giftling|tst");
	for (const end of [/^species:feat:0$/, /inner:0$/, /inner:0:skill:0$/]) assert.deepEqual(places(char, end), [["species", false]], String(end));
});

test("the plain Decisions keep their step", () => {
	const steps = Object.fromEntries(evaluate(hero({}, {}), idx).choices.map(c => [c.id, stepOf(c)]));
	assert.deepEqual([steps.abilities, steps.background, steps["species:size"], steps["species:feat:0"], steps["L1:class:skill:0"]], ["abilities", "background", "species", "species", "class"]);
	assert.equal(stepOf({id: "species:traits", kind: "optionalfeature", origin: {type: "species"}}), "species");
	assert.equal(stepOf({id: "x"}), "class");
});

test("steps: the 2014 rules have races, and the 2024 rules have species", () => {
	assert.equal(stepLabel("species", "2014"), "builder.step.race");
	assert.equal(stepLabel("species", "2024"), "builder.step.species");
	assert.equal(stepLabel("class", "2014"), "builder.step.class");
});

test("steps: the Pact Boon comes before the invocations that ask for it", () => {
	const [invocations, boon, spells] = [{id: "INV", types: ["EI"]}, {id: "boon", types: ["PB"]}, {id: "spells"}];
	assert.deepEqual(inOrder([invocations, boon, spells]).map(p => p.id), ["boon", "INV", "spells"]);
});
