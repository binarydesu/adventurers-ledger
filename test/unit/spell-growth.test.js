// The dice of a spell with a higher slot, when only the words say how they grow. All spells are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {spellRolls} from "../../shared/engine/casting.js";

const FIRE = "Each creature takes {@damage 3d6} fire damage.";
const TWO = "The target takes {@damage 2d6} fire damage and {@damage 1d8} cold damage.";
const HEAL = "A creature regains {@dice 2d4} hit points.";
const spell = (higher, text = FIRE, level = 2) => ({name: "Mossfire", level, entries: [text], entriesHigherLevel: [{type: "entries", name: "At Higher Levels", entries: [higher]}]});
const at = (slotLevel, ...about) => spellRolls(spell(...about), {slotLevel}).rolls.map(({expression}) => expression);

test("the damage grows with each slot level, in the words of both rules", () => {
	for (const text of [
		"When you cast this spell using a spell slot of 3rd level or higher, the damage increases by 1d6 for each slot level above 2nd.",
		"The damage increases by 1d6 for each spell slot level above 2.",
		"The fire damage increases by 1d6 for every level above 2nd.",
		"The spell deals an additional 1d6 fire damage for each slot level above 2nd.",
	]) {
		assert.deepEqual(at(2, text), ["3d6"], text);
		assert.deepEqual(at(5, text), ["6d6"], text);
	}
});

test("a step can have two slot levels", () => {
	const text = "The damage increases by 1d6 for every two slot levels above 2nd.";
	assert.deepEqual([3, 4, 5, 6].map(level => at(level, text)[0]), ["3d6", "4d6", "4d6", "5d6"]);
});

test("some slots have new dice", () => {
	const text = "When you cast this spell using a spell slot of 5th level or higher, the damage increases to 8d6.";
	assert.deepEqual([4, 5, 9].map(level => at(level, text)[0]), ["3d6", "8d6", "8d6"]);
	assert.deepEqual([3, 4, 5].map(level => at(level, "With a 3rd- or 4th-level spell slot, the damage increases to 5d6.")[0]), ["5d6", "5d6", "3d6"]);
});

test("a damage type says which of two dice grow", () => {
	assert.deepEqual(at(3, "The cold damage increases by 1d8 for each slot level above 2nd.", TWO), ["2d6", "2d8"]);
	assert.deepEqual(at(3, "The initial damage increases by 1d6 for each slot level above 2nd.", TWO), ["3d6", "1d8"]);
	assert.deepEqual(at(3, "The damage increases by 1d8 for each slot level above 2nd.", TWO), ["2d6", "2d8"], "only one of them has such a die");
});

test("healing and temporary hit points grow", () => {
	assert.deepEqual(at(4, "The healing increases by 2d4 for each slot level above 2nd.", HEAL), ["6d4"]);
	assert.deepEqual(at(3, "The target regains an additional 1d4 hit points for each slot level above 2nd.", HEAL), ["3d4"]);
	const moss = "You gain {@dice 1d6} temporary hit points.";
	assert.deepEqual(at(3, "You gain an additional 1d6 temporary hit points for each slot level above 2nd.", moss), ["2d6"]);
});

test("words that do not say which dice grow change nothing", () => {
	for (const [text, entries] of [
		["The damage increases by 1d10 for each slot level above 2nd.", TWO],
		["The damage you take is reduced by 1d6 for each slot level above 2nd.", TWO],
		["The radius increases by 10 feet for each slot level above 2nd.", TWO],
		["You can target one more creature for each slot level above 2nd.", TWO],
	]) assert.deepEqual(at(5, text, entries), ["2d6", "1d8"], text);
});

test("a sentence with a tag counts once", () => {
	assert.deepEqual(at(4, "The damage increases by {@scaledamage 3d6|2-9|1d6} for each slot level above 2nd."), ["5d6"]);
});

test("a cantrip without a table in the data grows with the steps of its text", () => {
	const cantrip = text => ({name: "Spark", level: 0, entries: ["The target takes {@damage 1d6} fire damage.", text]});
	const steps = cantrip("This spell's damage increases by 1d6 when you reach 5th level (2d6), 11th level (3d6), and 17th level (4d6).");
	assert.deepEqual([1, 5, 10, 11, 17].map(characterLevel => spellRolls(steps, {characterLevel}).rolls[0].expression), ["1d6", "2d6", "2d6", "3d6", "4d6"]);
	const other = cantrip("The damage increases by 1d6 when you reach levels 5 (2d6), 11 (3d6), and 17 (4d6).");
	assert.equal(spellRolls(other, {characterLevel: 11}).rolls[0].expression, "3d6");
	assert.equal(spellRolls(cantrip("The spark gets brighter at 5th level."), {characterLevel: 11}).rolls[0].expression, "1d6");
});

test("plain dice in front of damage are damage", () => {
	const [roll] = spellRolls({name: "Chillmoss", level: 1, entries: ["A creature takes {@dice 5d6} cold damage."]}, {slotLevel: 1}).rolls;
	assert.deepEqual([roll.kind, roll.expression], ["damage", "5d6"]);
});

test("texts in a wrong form change nothing", () => {
	for (const entriesHigherLevel of [null, {}, "x", [null, 7, {type: "entries"}]]) {
		assert.equal(spellRolls({...spell("x"), entriesHigherLevel}, {slotLevel: 5}).rolls[0].expression, "3d6");
	}
});
