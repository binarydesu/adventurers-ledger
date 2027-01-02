// The level at which a feature or an item casts a spell. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {castLevels, markedLevel} from "../../shared/engine/cast-levels.js";
import {runKeeper} from "../helpers/keeper.mjs";

const levels = text => [...castLevels([text])];

test("the mark of the data and the words of the text say the level", () => {
	assert.equal(markedLevel("spark bolt#3|tst"), 3);
	assert.equal(markedLevel("spark bolt#c"), null);
	assert.deepEqual(levels("You can cast {@spell spark bolt} as a 2nd-level spell."), [["spark bolt", 2]]);
	assert.deepEqual(levels("You can cast {@spell spark bolt|tst} at 3rd level from the lance."), [["spark bolt", 3]]);
	assert.deepEqual(levels("You can cast {@spell spark bolt} (save {@dc 15}) as a level 4 spell."), [["spark bolt", 4]]);
	assert.deepEqual(levels("You can cast {@spell spark bolt} (level 3 version, 2 charges)."), [["spark bolt", 3]]);
	assert.deepEqual(levels("You can expend 1 or more charges to cast one of these spells: {@spell spark bolt} (level 3 version, 2 charges)."), [["spark bolt", 3]]);
});

test("a sentence about other casts or a price for a level says nothing", () => {
	assert.deepEqual(levels("When you cast {@spell spark bolt} as a 2nd-level spell, you glow."), []);
	assert.deepEqual(levels("You can use 1 or more charges to cast {@spell spark bolt} at 2nd level."), []);
	assert.deepEqual(levels("You glow."), []);
});

const spellsOf = (ruleset, item, more = {}) => runKeeper({ruleset, items: [{name: "Lance", ...item}], ...more}).sheet.spellcasting.itemSpells;

for (const ruleset of ["2014", "2024"]) {
	test(`the spells of an item have the level and the rest of their text (${ruleset})`, () => {
		const entries = ["You can use the lance to cast {@spell fire test|tst} at 5th level. You can't do so again until you finish a long rest."];
		const change = data => data.spell.push({name: "Fire Test", source: "TST", level: 1, school: "V", entries: ["Test."], time: [{number: 1, unit: "action"}]});
		const [spell] = spellsOf(ruleset, {entries, attachedSpells: {daily: {1: ["fire test|tst"]}}}, {change});
		assert.equal(spell.castLevel, 5);
		assert.equal(spell.usage.id, "longRest");
		const [other] = spellsOf(ruleset, {entries: ["It can't be used again until the next dawn."], attachedSpells: {daily: {1: ["fire test|tst"]}}}, {change});
		assert.equal(other.castLevel ?? null, null);
		assert.equal(other.usage.id, "day");
	});
}
