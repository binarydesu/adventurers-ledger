// The class levels with their features and subclasses, through the interface of ClassLevels.
import {test} from "node:test";
import assert from "node:assert/strict";
import {createIndex} from "../../shared/engine/data-index.js";
import {ClassLevels} from "../../shared/engine/collect/class-levels.js";
import {collectorsFor} from "../helpers/collectors.mjs";

const TINKER = "tinker|hb";
const feature = (name, level, more = {}) => ({name, source: "HB", className: "Tinker", classSource: "HB", level, entries: ["Nothing."], ...more});
const ofPath = (name, level, more = {}) => feature(name, level, {subclassShortName: "Path", subclassSource: "HB", ...more});
const refTo = (name, level) => ({type: "refSubclassFeature", subclassFeature: `${name}|Tinker|HB|Path|HB|${level}`});
const idx = createIndex({
	sources: [{id: "HB", edition: "2014"}, {id: "NEW", edition: "2024"}],
	class: [
		{
			name: "Tinker", source: "HB", hd: {faces: 8}, proficiency: ["int"],
			startingProficiencies: {armor: ["light"], weapons: ["simple"]},
			multiclassing: {requirements: {int: 13}, proficienciesGained: {armor: ["shield"]}},
			classFeatures: [
				"Old Trick|Tinker|HB|1", "New Trick|Tinker|HB|1", "Lost|Tinker|HB|1",
				{classFeature: "Path Feature|Tinker|HB|2", gainSubclassFeature: true}, {classFeature: "More Path|Tinker|HB|4", gainSubclassFeature: true},
			],
			itemMasteriesProgression: [2, 2, 2, 3],
		},
		{
			name: "Reworked Guard", source: "HB", hd: {faces: 10}, proficiency: ["str"], startingProficiencies: {},
			classFeatures: ["Watch|Old Guard|OLD|1", "New Watch|Old Guard|OLD|1|EXTRA", "Own Watch|Reworked Guard|HB|1"],
		},
		{name: "Guard", source: "HB", hd: {faces: 10}, proficiency: ["str"], startingProficiencies: {armor: ["heavy"]}, multiclassing: {requirements: {str: 13}}},
	],
	classFeature: [
		feature("Old Trick", 1),
		feature("New Trick", 1, {isClassFeatureVariant: true, entries: ["This feature replaces the Old Trick feature."]}),
		feature("Path Feature", 2), feature("More Path", 4),
		feature("Watch", 1, {source: "OLD", className: "Old Guard", classSource: "OLD"}),
		feature("New Watch", 1, {source: "EXTRA", className: "Old Guard", classSource: "OLD", isClassFeatureVariant: true}),
		feature("Own Watch", 1, {className: "Reworked Guard"}),
	],
	subclass: [
		{
			name: "Path", shortName: "Path", source: "HB", className: "Tinker", classSource: "HB",
			subclassFeatures: ["Early|Tinker|HB|Path|HB|1", "Path|Tinker|HB|Path|HB|2", "Between|Tinker|HB|Path|HB|3"],
		},
		{name: "Path", shortName: "Path", source: "NEW", className: "Tinker", classSource: "HB", subclassFeatures: []},
	],
	subclassFeature: [
		ofPath("Early", 1), ofPath("Path", 2, {entries: ["You get this.", refTo("First", 2)]}),
		ofPath("First", 2, {resist: ["fire"], entries: ["You have resistance to fire damage.", refTo("Later", 3)]}),
		ofPath("Later", 3), ofPath("Between", 3, {resist: ["cold"], entries: ["While you rage, you have resistance to cold damage."]}),
	],
});
const collected = (classes, more = {}) => {
	const own = collectorsFor({ruleset: "2014", levels: classes.map(([key, hp]) => ({class: key, hp})), ...more}, idx);
	const levels = new ClassLevels(own);
	levels.addAll();
	return {...own, classLevels: levels};
};
const namesOf = ({features}) => features.all.map(f => f.name);

test("each level has its hit points, and a class that comes later gives fewer proficiencies", () => {
	const {classLevels, proficiencies, notes} = collected([["guard|hb", 3], [TINKER, 5], [TINKER, 99], ["lost|hb"]]);
	assert.deepEqual(classLevels.hitPoints.map(h => [h.classKey, h.value, h.rolled]), [["guard|hb", 10, false], [TINKER, 5, true], [TINKER, 5, true]]);
	assert.deepEqual([[...proficiencies.saves], [...proficiencies.armor].sort()], [["str"], ["heavy", "shield"]]);
	assert.deepEqual(notes.list.filter(n => n.key === "warn.unknownClass"), [{key: "warn.unknownClass", params: {level: 4, key: "lost|hb"}}]);
	assert.deepEqual([...classLevels.masteries], [[TINKER, {meleeOnly: false, rangedOnly: false, count: 2}]]);
});

test("a character with two classes needs the scores of both", () => {
	const missing = (classes, scores) => {
		const {classLevels, notes} = collected(classes);
		classLevels.checkMulticlass(scores);
		return notes.list.filter(n => n.key === "warn.multiclassPrereq").map(n => n.params.cls);
	};
	assert.deepEqual(missing([["guard|hb"], [TINKER]], {str: 10, int: 10}), ["Guard", "Tinker"]);
	assert.deepEqual(missing([["guard|hb"], [TINKER]], {str: 13, int: 10}), ["Tinker"]);
	assert.deepEqual(missing([[TINKER], [TINKER]], {str: 8, int: 8}), []);
});

test("an optional feature counts when the player uses it, and it takes the place of the other one", () => {
	const without = collected([[TINKER]]);
	const withIt = collected([[TINKER]], {choices: {"L1:ocf:new-trick": 1}});
	assert.deepEqual([namesOf(without), namesOf(withIt)], [["Old Trick"], ["New Trick"]]);
	const decision = without.decisions.choices.find(c => c.id === "L1:ocf:new-trick");
	assert.deepEqual([decision.optional, decision.help.replaces], [true, ["Old Trick"]]);
	assert.ok(without.notes.list.some(n => n.key === "warn.missingFeature" && n.params.uid === "Lost|Tinker|HB|1"));
});

test("a class has the features that its table takes from another class, and asks only for the optional ones", () => {
	const REWORKED = "reworked guard|hb";
	const without = collected([[REWORKED]]);
	assert.deepEqual(namesOf(without), ["Watch", "Own Watch"]);
	assert.deepEqual(without.decisions.choices.filter(c => c.optional).map(c => c.id), ["L1:ocf:new-watch"]);
	assert.deepEqual(namesOf(collected([[REWORKED]], {choices: {"L1:ocf:new-watch": 1}})), ["Watch", "New Watch", "Own Watch"]);
	// The filter for sources takes out the optional feature, but no part of the class.
	const own = collected([[REWORKED]], {sourcePolicy: {mode: "whitelist", list: ["HB"]}});
	assert.deepEqual([namesOf(own), own.decisions.choices.filter(c => c.optional)], [["Watch", "Own Watch"], []]);
});

test("there is one Decision for the subclass, with the print of the rules year or the stored one", () => {
	const decisionOf = (ruleset, stored) => {
		const {decisions} = collected([1, 2, 3, 4].map(() => [TINKER]), {ruleset, subclasses: {[TINKER]: stored}});
		const found = decisions.choices.filter(c => c.kind === "subclass");
		assert.equal(found.length, 1);
		return [found[0].options.map(o => o.source), found[0].missing, found[0].level];
	};
	const twin = [...idx.subclasses.keys()].find(key => key.endsWith("|new"));
	assert.deepEqual([decisionOf("2014"), decisionOf("2024"), decisionOf("2014", twin)], [[["HB"], true, 2], [["NEW"], true, 2], [["NEW"], false, 2]]);
});

test("a subclass gives the features that its texts name, each at its own level", () => {
	const key = [...idx.subclasses.keys()].find(k => k.endsWith("|hb"));
	const at = count => collected(Array.from({length: count}, () => [TINKER]), {subclasses: {[TINKER]: key}});
	const [second, third] = [at(2), at(3)];
	const own = all => all.features.all.filter(f => f.subclass).map(f => f.name);
	assert.deepEqual([own(second), own(third).sort()], [["Path", "First"], ["Between", "First", "Later", "Path"]]);
	// A resistance for a time is only a note.
	assert.deepEqual([...third.values.resist], ["fire"]);
	third.classLevels.addByFinalLevel();
	assert.deepEqual(third.notes.list.filter(n => n.params?.name).map(n => [n.params.name, n.params.code]), [["Between", "time"], ["Early", "early"]]);
});

test("a class gives the features that only the text of another one names, for both rules", () => {
	const ref = name => ({type: "refClassFeature", classFeature: `${name}|Drake|HB|1`});
	const ofDrake = (name, entries, more = {}) => ({name, source: "HB", className: "Drake", classSource: "HB", level: 1, entries, ...more});
	const own = createIndex({
		sources: [{id: "HB", edition: "2014"}],
		class: [{name: "Drake", source: "HB", hd: {faces: 8}, startingProficiencies: {}, classFeatures: ["Kin|Drake|HB|1", "Listed|Drake|HB|1", "Oath|Drake|HB|1"]}],
		classFeature: [
			ofDrake("Kin", ["This class is a species, so you don't choose a separate species when you choose this class.", ref("Scales"), ref("Listed"), ref("Kin")]),
			ofDrake("Scales", ["You have resistance to fire damage.", ref("Gills"), {type: "options", count: 1, entries: [ref("Wing"), ref("Fin")]}]),
			ofDrake("Gills", ["You have resistance to cold damage."]), ofDrake("Wing", ["Nothing."]), ofDrake("Fin", ["Nothing."]), ofDrake("Listed", ["Nothing."]),
			ofDrake("Oath", ["When you use your oath, you choose one of these effects.", ref("Glow"), ref("Harness")]),
			ofDrake("Glow", ["You have resistance to acid damage."]), ofDrake("Harness", ["You take a rest."], {isClassFeatureVariant: true}),
		],
	});
	for (const ruleset of ["2014", "2024"]) {
		const read = choices => {
			const all = collectorsFor({ruleset, levels: [{class: "drake|hb", hp: null}], choices}, own);
			new ClassLevels(all).addAll();
			return all;
		};
		const plain = read({});
		assert.deepEqual(namesOf(plain), ["Kin", "Scales", "Gills", "Listed", "Oath"], ruleset);
		assert.deepEqual([...plain.values.resist], ["fire", "cold"], "the player picks the glow at the table");
		assert.deepEqual(plain.decisions.choices.map(c => c.id), ["L1:fo:scales", "L1:ocf:harness"]);
		const chosen = read({"L1:fo:scales": ["Fin|Drake|HB|1"], "L1:ocf:harness": 1});
		assert.deepEqual(namesOf(chosen), ["Kin", "Scales", "Fin", "Gills", "Listed", "Oath", "Harness"]);
	}
});
