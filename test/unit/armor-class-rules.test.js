// The armor class: the "Unarmored Defense" of only one class, and natural armor beside worn armor.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";

const DEFENSE = "Unarmored Defense";
let idx;
before(async () => {
	const data = JSON.parse((await fixtureIndex()).res.json);
	const add = (name, features, extra = {}) => {
		data.class.push({name, source: "HB", hd: {number: 1, faces: 8}, proficiency: ["str", "dex"], startingProficiencies: {}, multiclassing: {}, classFeatures: features.map(([f, l]) => `${f}|${name}|HB|${l}`), ...extra});
		for (const [f, level] of features) data.classFeature.push({name: f, source: "HB", className: name, classSource: "HB", level, entries: ["Test."]});
	};
	add("Monk", [[DEFENSE, 1]]);
	// A homebrew class with the same name as a class of the rules, but the feature comes at another level.
	add("Barbarian", [[DEFENSE, 2]]);
	add("Shellguard", [[DEFENSE, 1]]);
	add("Sorcerer", [["Draconic Resilience", 1]]);
	idx = createIndex(data);
});

const hero = (classes, scores = {}, extra = {}) => ({
	...newCharacter({ruleset: "2014", name: "Ac"}), abilities: {method: "manual", base: {str: 10, dex: 14, con: 18, int: 10, wis: 16, cha: 10, ...scores}},
	levels: classes.map(c => ({class: c, hp: null})), ...extra,
});
const ac = (char, index = idx) => evaluate(char, index).sheet.ac;
const labels = a => a.candidates.map(c => c.label).sort();
const wear = (...names) => ({inventory: names.map((n, i) => ({id: `i${i}`, ref: n, qty: 1, equipped: true, attuned: true}))});

/** The index with one more species that has natural armor with this text. */
const LIZARD = {species: {key: "scaleling|hb"}};
const withTrait = (entries, name = "Natural Armor") => ({...idx, races: new Map(idx.races).set("scaleling|hb", {name: "Scaleling", source: "HB", size: ["M"], speed: 30, entries: [{type: "entries", name, entries}]})});

test("only the Unarmored Defense of the class that came first counts", () => {
	for (const ruleset of ["2014", "2024"]) {
		assert.equal(ac(hero(["monk|hb", "barbarian|ts1"], {}, {ruleset})).value, 15, `${ruleset}: 10 + 2 Dexterity + 3 Wisdom`);
		assert.equal(ac(hero(["barbarian|ts1", "monk|hb"], {}, {ruleset})).value, 16, `${ruleset}: 10 + 2 Dexterity + 4 Constitution`);
	}
});

test("first is the class that got the feature first, not the class of the first level", () => {
	assert.equal(ac(hero(["barbarian|hb", "monk|hb", "barbarian|hb"])).value, 15, "this Barbarian gets the feature at its level 2");
	assert.equal(ac(hero(["barbarian|hb", "barbarian|hb", "monk|hb"])).value, 16);
	assert.equal(ac(hero(["fighter|tst", "monk|hb", "barbarian|ts1"])).value, 15);
	assert.equal(ac(hero(["monk|hb"])).value, 15, "one class alone works as before");
	assert.equal(ac(hero(["fighter|tst"])).value, 12);
});

test("with a shield, the formula of the second class does not take the place of the first", () => {
	assert.equal(ac(hero(["monk|hb", "barbarian|ts1"], {}, wear("shield|tst"))).value, 14, "10 + 2 Dexterity + 2 shield");
	assert.equal(ac(hero(["barbarian|ts1", "monk|hb"], {}, wear("shield|tst"))).value, 18);
});

test("a homebrew class whose formula the app does not know still comes first", () => {
	assert.deepEqual(labels(ac(hero(["shellguard|hb", "monk|hb"]))), ["unarmored"]);
	assert.equal(ac(hero(["monk|hb", "shellguard|hb"])).value, 15);
});

test("formulas with another name still count beside Unarmored Defense", () => {
	const both = ac(hero(["monk|hb", "sorcerer|hb"], {wis: 10}));
	assert.deepEqual(labels(both), ["Draconic Resilience", DEFENSE, "unarmored"]);
	assert.equal(both.value, 15, "13 + 2 Dexterity");
	const scales = withTrait(["You have scales. When you aren't wearing armor, your AC is 15 + your Dexterity modifier."]);
	const natural = ac(hero(["monk|hb", "barbarian|ts1"], {}, LIZARD), scales);
	assert.deepEqual(labels(natural), ["Natural Armor", DEFENSE, "unarmored"]);
	assert.equal(natural.value, 17);
});
