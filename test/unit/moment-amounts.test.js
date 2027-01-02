// The hit points and the damage that a text gives at a moment stand on the sheet as notes, with the amount of this character.
// All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";

const SCORES = {abilities: {method: "manual", base: {str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 14}}};
const both = (name, run) => ["2014", "2024"].forEach(ruleset => test(`${name} (${ruleset})`, () => run(ruleset)));
const sheetOf = (ruleset, entries, more = {}) => runKeeper({ruleset, features: [{name: "Oak Gift", entries: [entries].flat()}], char: SCORES, ...more}).sheet;
/** The notes as [kind, value, condition]. */
const notes = (...about) => (sheetOf(...about).rollNotes || []).map(({kind, value, condition}) => [kind, value, condition]);

both("temporary hit points by a formula have the number of the character", ruleset => {
	assert.deepEqual(notes(ruleset, "When you fell a tree, you gain temporary hit points equal to your Wisdom modifier + your keeper level."), [
		["temp", "9", "when you fell a tree"],
	]);
	assert.deepEqual(notes(ruleset, "When you fell a tree, you gain 2d4 temporary hit points."), [["temp", "2d4", "when you fell a tree"]]);
});

both("hit points and damage by a formula have the number of the character", ruleset => {
	assert.deepEqual(notes(ruleset, "Whenever you drink the sap, you regain hit points equal to 1d6 + your Wisdom modifier."), [
		["heal", "1d6+3", "whenever you drink the sap"],
	]);
	assert.deepEqual(notes(ruleset, "When a creature touches the bark, it takes fire damage equal to your Charisma modifier."), [
		["harm", "2 fire", "when a creature touches the bark"],
	]);
	assert.deepEqual(notes(ruleset, "When you fall from a tree, the damage is reduced by an amount equal to your keeper level."), [["less", "6", "when you fall from a tree"]]);
});

both("a later level in the text raises the amount", ruleset => {
	const text = ["When you fell a tree, you gain 5 temporary hit points.", "This increases to 10 at 5th level and 15 at 11th level."];
	assert.deepEqual(notes(ruleset, text, {level: 4}), [["temp", "5", "when you fell a tree"]]);
	assert.deepEqual(notes(ruleset, text, {level: 6}), [["temp", "10", "when you fell a tree"]]);
});

both("the dice stand in the sentence before: the number rolled", ruleset => {
	const [[kind, value]] = notes(ruleset, "When you drink the sap, roll a d8. You regain hit points equal to the number rolled + your Wisdom modifier.");
	assert.deepEqual([kind, value], ["heal", "1d8+3"]);
});

both("the amount of a condition and of somebody else is no note", ruleset => {
	for (const text of [
		"The bark glows until the creature regains 5 hit points.",
		"When you fell a tree, your companion regains 2d6 hit points.",
		"You can't regain 2d4 hit points in this way.",
	]) assert.deepEqual(notes(ruleset, text), [], text);
});

both("what a hit deals stays with the damage of the hits, and has no second note", ruleset => {
	const sheet = sheetOf(ruleset, "Once on each of your turns when you hit a creature with a weapon attack, you can deal an extra 1d8 cold damage to it.");
	assert.deepEqual((sheet.rollNotes || []).filter(({kind}) => kind === "harm"), []);
});

both("a text with a table of effects gives no list of amounts", ruleset => {
	const many = Array.from({length: 8}, (_, i) => `When you draw card ${i + 2}, you regain ${i + 2}d6 hit points.`);
	assert.deepEqual(notes(ruleset, many), []);
});

both("a later feature gives the earlier one a larger die", ruleset => {
	const features = [
		{name: "Sap Draught", entries: ["When you drink the sap, you regain 1d4 hit points."]},
		{name: "Strong Sap", level: 5, entries: ["When you use your Sap Draught feature, you roll 1d8 rather than 1d4."]},
	];
	const value = level => runKeeper({ruleset, features, level}).sheet.rollNotes.find(({name}) => name === "Sap Draught").value;
	assert.equal(value(4), "1d4");
	assert.equal(value(5), "1d8");
});

both("damage of two types has both parts, and dice without a type count too", ruleset => {
	assert.deepEqual(notes(ruleset, "Each creature there must make a Dexterity saving throw, taking 2d6 slashing damage and 4d6 fire damage on a failed save."), [
		["harm", "2d6 slashing + 4d6 fire", "on a failed save"],
	]);
	assert.deepEqual(notes(ruleset, "Each creature there takes (6d6) force damage on a failed save."), [["harm", "6d6 force", "on a failed save"]]);
	assert.deepEqual(notes(ruleset, "On a failure, a creature takes 6d6 cold damage and it can't take reactions."), [["harm", "6d6 cold", "on a failure"]]);
	const [[, value]] = notes(ruleset, "Each creature there must make a Dexterity saving throw, taking 3d8 damage of the chosen type on a failed save.");
	assert.equal(value, "3d8");
});

both("a long story in front of the damage does not hide it", ruleset => {
	const story = `When you throw the oak ${"over the old and crooked fence of the garden ".repeat(5)}and say its word, it grows.`;
	assert.deepEqual(notes(ruleset, [`${story} Each creature there must make a Dexterity saving throw, taking 4d6 thunder damage on a failed save.`]), [
		["harm", "4d6 thunder", "on a failed save"],
	]);
});

both("with two amounts in a text, the one with the die of the later level grows", ruleset => {
	const text = [
		"When you fell a tree, the target takes 1d6 bludgeoning damage.", "When you spit, the target takes 2d10 acid damage.",
		"This damage increases by 1d10 when you reach 5th level (3d10).",
	];
	assert.deepEqual(notes(ruleset, text, {level: 6}).map(([, value]) => value), ["1d6 bludgeoning", "3d10 acid"]);
});

both("the damage of a natural weapon stands in its attack, and in no note", ruleset => {
	const bite = {name: "Bite", entries: ["Your jaws are a natural weapon, which you can use to make unarmed strikes. If you hit with them, "
		+ "you deal piercing damage equal to {@damage 1d6} + your Strength modifier."]};
	const {attacks, rollNotes = []} = runKeeper({ruleset, species: {name: "Oakling", entries: [{type: "entries", ...bite}]}, char: {species: {key: "oakling|hb"}}}).sheet;
	assert.ok(attacks.some(({name}) => name === "Bite"));
	assert.deepEqual(rollNotes.filter(({kind}) => kind === "harm"), []);
});
