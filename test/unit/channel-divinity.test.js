// Channel Divinity of two classes: in the 2014 rules a second class gives its effects, but no more uses.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {buildCounters} from "../../shared/engine/counters.js";
import {newCharacter} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";

const NAME = "Channel Divinity";
let idx;
before(async () => {
	const data = JSON.parse((await fixtureIndex()).res.json);
	const add = (name, level) => {
		const at = {className: name, classSource: "HB", source: "HB"};
		data.class.push({name, source: "HB", hd: {number: 1, faces: 8}, proficiency: ["wis", "cha"], startingProficiencies: {}, classFeatures: [`${NAME}|${name}|HB|${level}`, {classFeature: `Order|${name}|HB|${level}`, gainSubclassFeature: true}]});
		data.classFeature.push({name: NAME, ...at, level, entries: ["Test effects."]}, {name: "Order", ...at, level, entries: ["Test."]});
		data.subclass.push({name: "Test Order", shortName: "Test", source: "HB", className: name, classSource: "HB", subclassFeatures: [`${name} Glow|${name}|HB|Test|HB|${level}`]});
		data.subclassFeature.push({name: `${name} Glow`, ...at, subclassShortName: "Test", subclassSource: "HB", level, entries: ["As an action, you use your Channel Divinity to glow."]});
	};
	add("Cleric", 2);
	add("Paladin", 3);
	idx = createIndex(data);
});

const levels = (...parts) => parts.flatMap(([cls, n]) => Array.from({length: n}, () => ({class: `${cls}|hb`, hp: null})));
const sheet = (...parts) => evaluate({...newCharacter({ruleset: "2014"}), levels: levels(...parts), subclasses: {"cleric|hb": "cleric|hb|test|hb", "paladin|hb": "paladin|hb|test|hb"}}, idx).sheet;
const counters = (...parts) => sheet(...parts).resources.map(r => [r.id, r.name, r.max, r.recharge]);

test("two classes have one counter with the highest number of uses", () => {
	assert.deepEqual(counters(["cleric", 2], ["paladin", 3]), [["res:channel-divinity:cleric|hb", NAME, 1, "short"]]);
	assert.deepEqual(counters(["cleric", 6], ["paladin", 3]), [["res:channel-divinity:cleric|hb", NAME, 2, "short"]]);
	assert.deepEqual(counters(["paladin", 3], ["cleric", 6]), [["res:channel-divinity:paladin|hb", NAME, 2, "short"]], "the higher number can come from the second class");
});

test("the class that had the feature first keeps the id, so the spent uses stay", () => {
	assert.deepEqual(counters(["cleric", 1], ["paladin", 3]).map(r => r[0]), ["res:channel-divinity:paladin|hb"]);
	assert.deepEqual(counters(["cleric", 1], ["paladin", 3], ["cleric", 1]).map(r => r[0]), ["res:channel-divinity:paladin|hb"]);
});

test("one class keeps its counter", () => {
	assert.deepEqual(counters(["cleric", 2]), [["res:channel-divinity:cleric|hb", NAME, 1, "short"]]);
	assert.deepEqual(counters(["paladin", 3]), [["res:channel-divinity:paladin|hb", NAME, 1, "short"]]);
	assert.deepEqual(counters(["cleric", 18]).map(r => r[2]), [3]);
});

test("the subclass features of both classes use the one counter", () => {
	const {actions} = sheet(["cleric", 2], ["paladin", 3]);
	const uses = name => actions.rows.find(r => r.name === name)?.uses;
	assert.deepEqual([uses("Cleric Glow"), uses("Paladin Glow")], [["res:channel-divinity:cleric|hb"], ["res:channel-divinity:cleric|hb"]]);
});

const column = (name, uses) => ({key: `${name.toLowerCase()}|hb`, level: 1, cls: {name, classTableGroups: [{colLabels: [NAME, "Rages"], rows: [[uses, 2]]}]}});
const fromTables = ruleset => buildCounters({ruleset, classes: [column("Cleric", 2), column("Paladin", 3)], mod: {}, pb: 2, totalLevel: 2}).map(r => [r.id, r.max]);

test("a column of the class table follows the same rule, and other counters stay apart", () => {
	assert.deepEqual(fromTables("2014"), [["res:cleric|hb:channel-divinity", 3], ["res:cleric|hb:rages", 2], ["res:paladin|hb:rages", 2]]);
});

test("in the 2024 rules each class has its own counter", () => {
	assert.deepEqual(fromTables("2024"), [["res:cleric|hb:channel-divinity", 2], ["res:cleric|hb:rages", 2], ["res:paladin|hb:channel-divinity", 3], ["res:paladin|hb:rages", 2]]);
});
