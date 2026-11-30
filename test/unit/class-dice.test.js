// Class dice: the values come from the class table at the level of each class.
import {test} from "node:test";
import assert from "node:assert/strict";
import {cellValue, classDice} from "../../shared/engine/class-dice.js";

const die = (number, faces) => ({type: "dice", toRoll: [{number, faces}], rollable: true});
const rogue = {name: "Rogue", source: "TST", classTableGroups: [{colLabels: ["Sneak Attack"], rows: Array.from({length: 20}, (_, i) => [die(Math.floor(i / 2) + 1, 6)])}]};
const barbarian = {name: "Barbarian", source: "TST", classTableGroups: [{colLabels: ["Rages", "{@filter Rage Damage|x}"], rows: Array.from({length: 20}, () => ["2", {type: "bonus", value: 2}])}]};
const plain = {name: "Fighter", source: "TST", classTableGroups: [{colLabels: ["Second Wind"], rows: [["2"]]}]};

test("each class shows the value of its own level", () => {
	const list = classDice([{key: "rogue", cls: rogue, level: 5}, {key: "barb", cls: barbarian, level: 2}]);
	assert.deepEqual(list.map(d => [d.name, d.value, d.dice, d.className]), [["Sneak Attack", "3d6", true, "Rogue"], ["Rage Damage", "+2", false, "Barbarian"]]);
	assert.deepEqual(classDice([{key: "f", cls: plain, level: 1}]), []);
	assert.deepEqual(classDice([{key: "r", cls: rogue, level: 99}]), [], "no row, no value");
});

test("the 2014 bard gets its die from the levels of its text, and a bard with a column from the column", () => {
	const bard = {name: "Bard", source: "PHB", classTableGroups: []};
	assert.deepEqual([1, 5, 10, 15, 20].map(level => classDice([{key: "b", cls: bard, level}])[0].value), ["1d6", "1d8", "1d10", "1d12", "1d12"]);
	const newBard = {name: "Bard", source: "XPHB", classTableGroups: [{colLabels: ["Bardic Die"], rows: [[die(1, 6)]]}]};
	assert.deepEqual(classDice([{key: "b", cls: newBard, level: 1}]).map(d => [d.value, d.damage]), [["1d6", false]]);
	assert.deepEqual(classDice([{key: "b", cls: {name: "Bard", source: "HOMEBREW"}, level: 3}]), []);
});

test("a cell that is no die and no bonus gives nothing", () => {
	assert.deepEqual(cellValue("{@dice 1d4}"), {value: "1d4", dice: true});
	assert.deepEqual(cellValue("d6"), {value: "1d6", dice: true});
	for (const bad of ["—", "2", "", null, {type: "dice", toRoll: [{faces: 1}]}, {type: "bonus", value: 0}, {type: "bonusSpeed", value: 10}, "1d6<script>"]) assert.equal(cellValue(bad), null, JSON.stringify(bad));
});
