// The free rules (SRD) give some entries another name than the books. A character of the demo has these names.
import {test} from "node:test";
import assert from "node:assert/strict";
import {createIndex} from "../../shared/engine/data-index.js";
import {withBookNames} from "../../shared/engine/srd-names.js";

const spell = (name, source, more = {}) => ({name, source, level: 2, school: "V", ...more});
const idx = createIndex({
	spell: [
		spell("Maker's Wet Arrow", "PHB", {srd: "Wet Arrow"}),
		spell("Maker's Wet Arrow", "XPHB", {srd52: "Wet Arrow"}),
		spell("Plain Light", "XPHB", {srd52: true}),
		spell("Owner's Sword", "XPHB", {srd52: "Taken Name"}),
		spell("Taken Name", "XPHB"),
	],
	item: [{name: "Maker's Bag", source: "XDMG", srd52: "Handy Bag"}],
});

test("srd names: the picks and the items get the names of the books", () => {
	const char = {
		name: "Ada",
		choices: {"L1:spell": ["wet arrow|xphb", "plain light|xphb"], "L2:spell": "wet arrow|phb"},
		pools: {"spells:wizard|xphb:prepared": ["wet arrow|xphb"]},
		inventory: [{id: "a", ref: "handy bag|xdmg", qty: 1}],
		state: {hp: {current: 7}, resourcesUsed: {"spell:wet arrow|xphb": 1}},
	};
	const before = structuredClone(char);
	assert.deepEqual(withBookNames(char, idx), {
		name: "Ada",
		choices: {"L1:spell": ["maker's wet arrow|xphb", "plain light|xphb"], "L2:spell": "maker's wet arrow|phb"},
		pools: {"spells:wizard|xphb:prepared": ["maker's wet arrow|xphb"]},
		inventory: [{id: "a", ref: "maker's bag|xdmg", qty: 1}],
		state: {hp: {current: 7}, resourcesUsed: {"spell:maker's wet arrow|xphb": 1}},
	});
	assert.deepEqual(char, before, "the character itself stays as it is");
});

test("srd names: an entry that really has the name keeps it, and so does a longer name", () => {
	const char = {choices: {a: "taken name|xphb", b: "very wet arrow|xphb", c: "wet arrow|xphb2"}};
	assert.deepEqual(withBookNames(char, idx), char);
});

test("srd names: data without other names changes nothing", () => {
	const char = {choices: {a: "wet arrow|xphb"}};
	assert.deepEqual(withBookNames(char, createIndex({spell: [spell("Wet Arrow", "XPHB")]})), char);
});
