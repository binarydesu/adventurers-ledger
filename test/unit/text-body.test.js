// Hit points and an armor class without armor that a feature or a trait gives, and names only in its text. All texts are
// invented. The number comes from the wording and not from the name or the rules year, so a 2014 feature in a 2024 party
// keeps its own numbers.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";

const RULESETS = ["2014", "2024"];
const ABILITIES = {method: "manual", base: {str: 10, dex: 14, con: 12, int: 10, wis: 16, cha: 18}, rolled: null};
const body = (opts, ruleset = "2024") => {
	const {char, ...more} = opts;
	const {hp, ac} = runKeeper({ruleset, ...more, char: {abilities: ABILITIES, ...char}}).sheet;
	return {hp: hp.max, ac: ac.value};
};
/** How many more hit points the character has with these options. */
const more = (opts, ruleset) => body(opts, ruleset).hp - body({level: opts.level}, ruleset).hp;
const acOf = (text, opts = {}, ruleset) => body({features: [text], ...opts}, ruleset).ac;

/* Hit points */

test("a trait of the species gives hit points for each level of the character", () => {
	const trait = text => ({entries: [{type: "entries", name: "Hardy", entries: [text]}]});
	for (const ruleset of RULESETS) {
		for (const when of ["every time", "whenever", "each time"]) {
			assert.equal(more({level: 5, species: trait(`Your hit point maximum increases by 2, and it increases by 2 ${when} you gain a level.`)}, ruleset), 10, when);
		}
		assert.equal(more({level: 5, species: trait("Your hit point maximum increases by 3, and it increases by 1 again whenever you gain a level.")}, ruleset), 7);
	}
});

test("a class feature gives hit points for each level of its class, from the level of the feature on", () => {
	const at = (level, text) => ({level: 6, features: [{name: "Bark", level, entries: [text]}]});
	for (const ruleset of RULESETS) {
		assert.equal(more(at(1, "At 1st level, your hit point maximum increases by 1 and increases by 1 again whenever you gain a level in this class."), ruleset), 6);
		assert.equal(more(at(3, "Your {@variantrule Hit Points|TST|Hit Point} maximum increases by 3, and it increases by 1 whenever you gain another Keeper level."), ruleset), 6);
		assert.equal(more(at(3, "Your hit point maximum increases by 7, and it increases by 1 whenever you gain another Keeper level."), ruleset), 10);
		assert.equal(more(at(3, "Your hit point maximum increases by an amount equal to twice your keeper level."), ruleset), 12);
	}
});

test("hit points of another class, for a time or for another creature count nothing", () => {
	for (const text of [
		"Your hit point maximum increases by 1, and it increases by 1 again whenever you gain a level in the wizard class.",
		"Your hit point maximum increases by 3, and increases by 1 again whenever you gain a level.",
		"While you rage, your hit point maximum increases by an amount equal to your keeper level.",
		"Your companion's hit point maximum increases by an amount equal to your keeper level.",
		"Your hit point maximum decreases by 1, and it decreases by 1 every time you gain a level.",
	]) assert.equal(more({level: 6, features: [text]}), 0, text);
});

test("the text counts before the row of curated.js, and never beside it", () => {
	const trait = text => ({level: 4, species: {entries: [{type: "entries", name: "Dwarven Toughness", entries: [text]}]}});
	assert.equal(more(trait("Your hit point maximum increases by 2, and it increases by 2 every time you gain a level.")), 8);
	assert.equal(more(trait("You are hard to kill.")), 4, "the row");
});

/* Armor class */

test("the numbers of the text make the armor class without armor, in both rules", () => {
	for (const ruleset of RULESETS) {
		assert.equal(acOf("When you aren't wearing armor, your AC equals 13 + your Dexterity modifier.", {}, ruleset), 15);
		assert.equal(acOf("While you aren't wearing armor, your base {@variantrule Armor Class|TST} equals 10 plus your Dexterity and Charisma modifiers.", {}, ruleset), 16);
		assert.equal(acOf("Beginning at 1st level, while you are wearing no armor and not wielding a shield, your AC equals 10 + your Dexterity modifier + your Wisdom modifier.", {}, ruleset), 15);
	}
});

test("a shield counts beside a formula only when the text allows it", () => {
	const shield = {cls: {startingProficiencies: {armor: ["shield"]}}, items: [{type: "S", ac: 2}]};
	assert.equal(acOf("While you aren't wearing armor, your base AC is 13 + your Dexterity modifier.", shield), 17);
	assert.equal(acOf("While you aren't wearing armor or wielding a shield, your base AC is 13 + your Dexterity modifier.", shield), 14, "only 10 + Dexterity + the shield");
});

test("an armor class can have a maximum for the modifier", () => {
	for (const ruleset of RULESETS) {
		assert.equal(acOf("While you aren't wearing armor, your AC equals 15 + your Dexterity modifier (maximum of 2).", {}, ruleset), 17);
		assert.equal(acOf("While you aren't wearing armor, your AC equals 15 + your Dexterity modifier (maximum of 1).", {}, ruleset), 16);
	}
});

test("an armor class in a form or of another creature gives nothing", () => {
	for (const text of [
		"As a bonus action, you turn into a tree. While you aren't wearing armor, your AC equals 16 + your Dexterity modifier.",
		"Your companion's AC equals 16 + your Dexterity modifier.",
		"Your AC equals 16 + your Dexterity modifier.",
	]) assert.equal(acOf(text), 12, text);
});

/* Shields */

test("2024: a shield raises the armor class only with training. 2014: always", () => {
	const items = [{type: "S", ac: 2}];
	const trained = {startingProficiencies: {armor: ["shield"]}};
	assert.deepEqual(RULESETS.map(ruleset => body({items}, ruleset).ac), [14, 12]);
	assert.deepEqual(RULESETS.map(ruleset => body({items, cls: trained}, ruleset).ac), [14, 14]);
	assert.equal(body({features: ["You gain training with shields."], items}).ac, 14, "training from the text of a feature");
	assert.equal(body({items: [{type: "S", ac: 2, bonusAc: "+1"}]}).ac, 13, "the magic of the shield is no part of the training");
});
