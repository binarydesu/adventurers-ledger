// "Fill all" and "Quick build" take a feat only once, as the rules say, unless its text or its data allows more.
import test from "node:test";
import assert from "node:assert/strict";
import {evaluate} from "../../shared/engine/evaluate.js";
import {fill} from "../../shared/engine/decisions.js";
import {newCharacter} from "../../shared/character.js";
import {fixtureIndex, seededRand} from "../helpers/helpers.mjs";

const {idx} = await fixtureIndex();
const SEEDS = Array.from({length: 40}, (_, seed) => seed + 1);
const FEAT_LEVELS = [4, 8, 12, 16];

const RULES = [
	{ruleset: "2014", src: "HB14", edition: "classic"},
	{ruleset: "2024", src: "HB24", edition: "one"},
];

/** The data with only these feats, and with a class that gives a feat at four levels and one from its background. */
function world ({src, edition, ruleset}, feats) {
	const key = name => `${name}|${src}`.toLowerCase();
	const maps = Object.fromEntries(["classes", "classFeatures", "backgrounds"].map(name => [name, new Map(idx[name])]));
	const own = {...idx, ...maps, feats: new Map(feats.map(feat => [`${feat.name}|${feat.source ?? src}`.toLowerCase(), {source: src, category: "G", edition, entries: [], ...feat}]))};
	const asi = "Ability Score Improvement";
	own.classes.set(key("Learner"), {
		name: "Learner", source: src, edition, hd: {number: 1, faces: 8}, proficiency: ["wis", "cha"],
		classFeatures: FEAT_LEVELS.map(level => `${asi}|Learner|${src}|${level}`),
	});
	for (const level of FEAT_LEVELS) {
		own.classFeatures.set(`${asi}|learner|${src}|${level}|${src}`.toLowerCase(), {name: asi, source: src, className: "Learner", classSource: src, level, entries: []});
	}
	own.backgrounds.set(key("Watcher"), {name: "Watcher", source: src, edition, entries: [], feats: [{[key("Watchful")]: true}]});
	const char = {
		...newCharacter({ruleset, name: "A"}), background: {key: key("Watcher")}, levels: Array.from({length: 16}, () => ({class: key("Learner"), hp: null})),
	};
	const featsOf = made => evaluate(made, own).features.filter(f => f.feat).map(f => f.name);
	return {own, char, featsOf, fillWith: seed => featsOf(fill(char, own, {rand: seededRand(seed)}).char)};
}

const twice = names => names.filter((name, i) => names.indexOf(name) !== i);

for (const rules of RULES) {
	const it = (name, run) => test(`${rules.ruleset}: ${name}`, run);

	it("a feat that the background or a level gave does not come again", () => {
		const {fillWith} = world(rules, ["Watchful", "Quick", "Strong", "Calm", "Loud", "Brave"].map(name => ({name})));
		const made = SEEDS.map(fillWith);
		assert.ok(made.some(names => names.length >= 3), "the levels give feats");
		assert.deepEqual(made.flatMap(twice), []);
	});

	it("a feat with the same name in another book is the same feat", () => {
		const {fillWith} = world(rules, [{name: "Watchful"}, {name: "Watchful", source: "HBX"}, {name: "Quick"}, {name: "Quick", source: "HBX"}]);
		assert.deepEqual(SEEDS.map(fillWith).flatMap(twice), []);
	});

	it("a feat that the data or its text allows again can come again", () => {
		const texts = ["You can select this feat multiple times.", "You can take this feat more than once.", "This feat can be taken several times."];
		for (const feat of [{repeatable: true}, ...texts.map(text => ({entries: ["You learn.", {type: "entries", name: "Repeatable", entries: [text]}]}))]) {
			const {fillWith} = world(rules, [{name: "Watchful"}, {name: "Study", ...feat}]);
			assert.ok(SEEDS.map(fillWith).some(names => twice(names).includes("Study")), JSON.stringify(feat));
		}
	});

	it("a text that forbids a second time, or counts something else, does not allow it", () => {
		for (const text of ["You can't take this feat more than once.", "When you take this feat, you gain a spark. You can use it multiple times."]) {
			const {fillWith} = world(rules, [{name: "Watchful"}, {name: "Study", entries: [text]}]);
			assert.deepEqual(SEEDS.map(fillWith).flatMap(twice), [], text);
		}
	});

	it("a feat that asks for another choice each time comes only once", () => {
		for (const text of ["You can take this feat more than once, but you must choose a different school each time.", "You can select this feat multiple times. Each time you do so, you must choose a different damage type."]) {
			const {fillWith} = world(rules, [{name: "Watchful"}, {name: "Study", repeatable: true, entries: [text]}]);
			assert.deepEqual(SEEDS.map(fillWith).flatMap(twice), [], text);
		}
	});
}
