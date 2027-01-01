// The casting time of a spell in words: the 2024 books say "Action", the 2014 books say "1 action".
import {test} from "node:test";
import assert from "node:assert/strict";
import {spellTime} from "../../shared/spell-text.js";

const idx = {sourceById: new Map([["new", {edition: "2024"}], ["old", {edition: "2014"}], ["brew", {edition: null, homebrew: true}]])};
const spell = (source, ...time) => ({name: "Test", source, time});
const ACTION = {number: 1, unit: "action"};
const BONUS = {number: 1, unit: "bonus"};
const SIGHT = {number: 1, unit: "reaction", condition: "which you take when you see {@creature a rat}"};

test("a spell of a 2024 book has the words of the 2024 rules", () => {
	assert.equal(spellTime(spell("NEW", ACTION), idx), "Action");
	assert.equal(spellTime(spell("NEW", ACTION, BONUS), idx), "Action or Bonus Action");
	assert.equal(spellTime(spell("NEW", SIGHT), idx), "Reaction, which you take when you see a rat");
});

test("a spell of a 2014 book, and of a homebrew without a version, has the words of the 2014 rules", () => {
	for (const source of ["OLD", "BREW", "UNKNOWN"]) {
		assert.equal(spellTime(spell(source, ACTION, BONUS), idx), "1 action or 1 bonus action");
		assert.equal(spellTime(spell(source, SIGHT), idx), "1 reaction, which you take when you see a rat");
	}
	assert.equal(spellTime(spell("NEW", ACTION)), "1 action", "without the data");
});

test("longer times are the same in both versions, and a wrong field gives no text", () => {
	for (const source of ["NEW", "OLD"]) {
		assert.equal(spellTime(spell(source, {number: 1, unit: "minute"}), idx), "1 minute");
		assert.equal(spellTime(spell(source, {number: 8, unit: "hour"}), idx), "8 hours");
		assert.equal(spellTime(spell(source, {number: 2, unit: "action"}), idx), "2 actions");
		assert.equal(spellTime(spell(source, null, "action"), idx), "");
		assert.equal(spellTime({source, time: "action"}, idx), "");
		assert.equal(spellTime(spell(source, {number: 1, unit: "toString"}), idx), "1 toString");
	}
});
