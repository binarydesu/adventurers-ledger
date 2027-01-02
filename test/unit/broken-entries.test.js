// Homebrew can have entries in a wrong form. A reader of the texts may find nothing in them, but the sheet must still come.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";
import {spellRolls} from "../../shared/engine/casting.js";
import {spellValues} from "../../shared/engine/spell-values.js";

const TEXT = "You regain all expended moss dice when you finish a long rest. You have resistance to fire damage while you glow.";
const AFTER = {type: "entries", name: "Glow", entries: ["You glow."]};
const BROKEN = {
	"a table without labels": {type: "table", colLabels: null, rows: [["1", "2"]]},
	"a table without rows": {type: "table", colLabels: ["Level", "Moss Dice"], rows: null},
	"a table with a text in place of rows": {type: "table", colLabels: ["Level", "Moss Dice"], rows: "1"},
	"a row that is none": {type: "table", colLabels: ["Level", "Moss Dice"], rows: [null, "1", {}]},
	"a list with an object in place of items": {type: "list", items: {}},
	"a list with a number in place of items": {type: "list", items: 5},
	"a list without items": {type: "list"},
	"a block with a number in place of entries": {type: "entries", name: "Moss", entries: 7},
	"a block with a number as its name": {type: "entries", name: 7, entries: ["You glow."]},
	"a tag without its end": "You can cast {@spell fog|tst|it without expending a spell slot.",
	"options without a name": ["Choose one of the following options:", {type: "list", items: [{type: "item", entry: "You glow."}, null, {type: "item", name: 7}]}],
	"options without a text": ["Choose one of the following options:", {type: "entries", name: "Shell"}, {type: "entries", name: "Root", entries: {}}],
	"an inset with an object in place of entries": ["You learn each of the following techniques.", {type: "inset", name: "Techniques", entries: {}}],
	"a filter without a value": `Choose one {@filter moss spell|spells|level} as your surge spell. ${TEXT}`,
	nothing: null,
};

for (const ruleset of ["2014", "2024"]) {
	for (const [name, entry] of Object.entries(BROKEN)) {
		test(`the sheet comes with ${name} (${ruleset})`, () => {
			const {sheet} = runKeeper({ruleset, features: [{name: "Moss", entries: [TEXT, entry, AFTER].flat()}]});
			assert.ok(sheet.hp.max > 0);
		});
	}
}

// The readers of an item and of a higher slot see the same wrong forms.
for (const ruleset of ["2014", "2024"]) {
	test(`the sheet comes with an item whose entries have a wrong form (${ruleset})`, () => {
		for (const [name, entry] of Object.entries(BROKEN)) {
			const fields = {bonusAc: "+1", bonusSavingThrow: "+1", modifySpeed: {static: {fly: 30}}};
			for (const entries of [[TEXT, entry, AFTER].flat(), entry]) {
				const {sheet} = runKeeper({ruleset, items: [{...fields, entries}]});
				assert.ok(sheet.hp.max > 0, name);
			}
		}
	});
}

test("a spell whose entries have a wrong form has no dice and no effect, and nothing stops", () => {
	for (const [name, entry] of Object.entries(BROKEN)) {
		for (const entries of [[entry, AFTER].flat(), entry]) {
			for (const level of [0, 3]) {
				const spell = {name: "Moss", source: "HB", level, damageInflict: ["fire"], duration: [{type: "special"}], entries, entriesHigherLevel: entries};
				assert.deepEqual(spellRolls(spell, {slotLevel: 9, characterLevel: 17}).rolls, [], name);
				assert.doesNotThrow(() => spellValues(spell), name);
			}
		}
	}
});
