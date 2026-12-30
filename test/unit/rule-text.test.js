// The rule behind a Decision: the feature whose text the builder shows beside it.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {ruleOf} from "../../shared/engine/rule-text.js";
import {newCharacter} from "../../shared/character.js";

let idx;
before(async () => {
	const base = (await fixtureIndex()).idx;
	const feature = (name, level, over = {}) => [`${name.toLowerCase()}|warden|hbw|${level}|hbw`, {name, source: "HBW", className: "Warden", classSource: "HBW", level, entries: [`Text of ${name}.`], ...over}];
	const warden = {
		name: "Warden", source: "HBW", hd: {number: 1, faces: 8}, proficiency: ["str"], subclassTitle: "Path",
		optionalfeatureProgression: [{name: "Moss Tricks", featureType: ["MT"], progression: {1: 1}}],
		classFeatures: ["Moss Trick|Warden|HBW|1", "Bark Skin|Warden|HBW|1", {classFeature: "Way of the Moss|Warden|HBW|2", gainSubclassFeature: true}, "Second Skin|Warden|HBW|2"],
	};
	idx = {
		...base,
		classes: new Map([...base.classes, ["warden|hbw", warden]]),
		classFeatures: new Map([...base.classFeatures, feature("Moss Trick", 1), feature("Bark Skin", 1, {skillProficiencies: [{choose: {from: ["nature", "survival"]}}]}),
			feature("Way of the Moss", 2), feature("Second Skin", 2, {isClassFeatureVariant: true})]),
		optionalfeatures: new Map([...base.optionalfeatures, ["glow|hbw", {name: "Glow", source: "HBW", featureType: ["MT"], entries: []}]]),
		subclasses: new Map([...base.subclasses, ["warden|hbw|fern|hbw", {name: "Fern", shortName: "Fern", source: "HBW", className: "Warden", classSource: "HBW", subclassFeatures: []}]]),
	};
});

const levels = (...list) => list.flatMap(([key, n]) => Array.from({length: n}, () => ({class: key, hp: null})));
/** The names of the rules of all Decisions that have one: {id: name}. */
function rules (ruleset, list, choices = {}) {
	const res = evaluate({...newCharacter({ruleset, name: "A"}), species: {key: "testling|tst"}, background: {key: "sentinel|tst"}, levels: levels(...list), choices}, idx);
	return Object.fromEntries([...res.choices, ...res.pools].map(d => [d.id, ruleOf(d, res, idx)]).filter(([, rule]) => rule).map(([id, rule]) => [id, rule.name]));
}

test("2024: feats, masteries, spells and the subclass have the text of their feature", () => {
	const found = rules("2024", [["fighter|tst", 4], ["wizard|tst", 1]], {"L4:asi": "tough|tst"});
	assert.equal(found["subclass:fighter|tst"], "Fighter Subclass");
	assert.equal(found["L4:asi"], "Ability Score Improvement");
	assert.equal(found.mastery, "Weapon Mastery");
	assert.equal(found["spells:wizard|tst:cantrips"], "Spellcasting");
	assert.equal(found["L1:class:skill:0"], undefined, "the skills of a class have no text of their own");
});

test("2014: the Ability Score Improvement has its text, and no Weapon Mastery appears", () => {
	const found = rules("2014", [["barbarian|ts1", 4]]);
	assert.equal(found["L4:asi"], "Ability Score Improvement");
	assert.equal(found.mastery, undefined);
});

test("homebrew: a choice of a feature, an optional feature that is not taken, a subclass and a pool with a plural", () => {
	for (const ruleset of ["2014", "2024"]) {
		const found = rules(ruleset, [["warden|hbw", 2]]);
		assert.equal(found["L1:gain:bark-skin:skill:0"], "Bark Skin");
		assert.equal(found["L2:ocf:second-skin"], "Second Skin");
		assert.equal(found["subclass:warden|hbw"], "Way of the Moss");
		assert.equal(found["opt:warden|hbw:moss-tricks"], "Moss Trick");
	}
});

test("the decision of a feat has the text of the feat, not of the class feature with the same name", () => {
	const res = evaluate({...newCharacter({ruleset: "2024", name: "A"}), levels: levels(["fighter|tst", 4]), choices: {"L4:asi": "ability score improvement|tst"}}, idx);
	const rule = ruleOf(res.choices.find(c => c.id === "feat:L4:asi:ability:alt"), res, idx);
	assert.deepEqual(rule.entries, ["Increase scores."]);
});
