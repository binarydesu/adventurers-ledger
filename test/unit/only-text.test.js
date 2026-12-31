// What a feature promises only in its text: the sheet names it, and it does not name what the app applies. All texts are
// invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {evaluate} from "../../shared/engine/evaluate.js";
import {createTextCheck, shownFeatureOf} from "../../shared/engine/only-text.js";
import {promisesOf} from "../../shared/engine/promises.js";
import {keeperCase} from "../helpers/keeper.mjs";

const RULESETS = ["2014", "2024"];

/** {name of a feature: the kinds that stand only in its text}, without the features that have none. */
function onlyText (opts) {
	const {char, idx} = keeperCase(opts);
	const check = createTextCheck(char, idx);
	const found = evaluate(char, idx).features.map(f => [f.name, check.kindsOf(f)]);
	return Object.fromEntries(found.filter(([, kinds]) => kinds.length));
}
const ofFeature = (text, opts = {}) => onlyText({features: [[text].flat()], ...opts})["Feature 0"] || [];
const trait = text => ({type: "entries", name: "Trait", entries: [text]});

test("a value that no reader applies is only text", () => {
	for (const ruleset of RULESETS) {
		assert.deepEqual(ofFeature("You have advantage on your next attack roll.", {ruleset}), ["advantage"]);
		assert.deepEqual(ofFeature("While you glow, your speed increases by 10 feet and you have resistance to fire damage.", {ruleset}), ["speed", "resist"]);
		assert.deepEqual(ofFeature("Until the end of the turn, you gain a +2 bonus to AC.", {ruleset}), ["ac"]);
		assert.deepEqual(ofFeature("When you hit a creature, the attack deals an extra 1d6 damage.", {ruleset}), ["damage"]);
	}
});

test("a value that the sheet has from the feature is not only text", () => {
	const applied = [
		"Your speed increases by 10 feet.", "You have resistance to fire damage.", "You gain a +2 bonus to initiative.", "You have darkvision with a range of 60 feet.",
		"You have advantage on initiative rolls.", "You have advantage on saving throws against poison.",
		"You gain proficiency in the Stealth skill.", "You can add your Wisdom modifier to your initiative rolls.",
	];
	for (const ruleset of RULESETS) for (const text of applied) assert.deepEqual(ofFeature(text, {ruleset}), [], text);
});

test("a value that needs armor or a score counts as applied, also when the character has neither now", () => {
	const abilities = {method: "manual", base: {str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10}};
	for (const ruleset of RULESETS) {
		assert.deepEqual(ofFeature("While you are wearing armor, you gain a +1 bonus to AC.", {ruleset}), []);
		assert.deepEqual(ofFeature("You gain a +1 bonus to all saving throws per magic item you are currently attuned to.", {ruleset}), []);
		assert.deepEqual(ofFeature("You can add your Charisma modifier to your initiative rolls.", {ruleset, char: {abilities}}), []);
	}
});

test("a value that two features give is on the sheet for both", () => {
	const text = "You have resistance to fire damage.";
	for (const ruleset of RULESETS) assert.deepEqual(onlyText({ruleset, features: [[text], [text]]}), {});
});

test("a value that the player chooses counts as applied", () => {
	const text = "You gain proficiency in one of the following skills of your choice: Arcana or History.";
	for (const ruleset of RULESETS) assert.deepEqual(ofFeature(text, {ruleset}), []);
});

test("a trait counts the fields of its species, and still names what the fields do not have", () => {
	for (const ruleset of RULESETS) {
		const ofTrait = (text, fields = {}) => onlyText({ruleset, species: {entries: [trait(text)], ...fields}});
		assert.deepEqual(ofTrait("You have resistance to cold damage from the ice of your home.", {resist: ["cold"]}), {});
		assert.deepEqual(ofTrait("While you hide, you have resistance to cold damage.", {speed: 40}), {Trait: ["resist"]});
	}
});

test("a sentence about somebody else promises the character nothing", () => {
	assert.deepEqual(promisesOf("The target gains a +2 bonus to AC."), []);
	assert.deepEqual(promisesOf("Your companion gains a +2 bonus to AC."), []);
	assert.deepEqual(promisesOf("As a bonus action, you make an attack roll."), []);
	assert.deepEqual(promisesOf("You learn the comprehend languages spell."), []);
});

test("a number belongs to the part of the sentence in which it stands", () => {
	assert.deepEqual(promisesOf("Your speed increases by 10 feet, and you have advantage on Dexterity saving throws."), ["speed", "advantage"]);
	assert.deepEqual(promisesOf("You gain a +1 bonus to AC and saving throws."), ["ac", "save"]);
});

test("a part of a feature belongs to the feature that the sheet lists before it", () => {
	const features = [{name: "A"}, {name: "B"}, {name: "Part", hiddenInList: true}];
	assert.deepEqual([0, 1, 2].map(i => shownFeatureOf(features, i).name), ["A", "B", "B"]);
});

test("a value that a switch of a state gives is not only text, also while the switch is off", () => {
	const hardened = {name: "Hardened", entries: ["For 1 minute, you have resistance to cold damage."]};
	const {char, idx} = keeperCase({features: [hardened]});
	const feature = evaluate(char, idx).features.find(({name}) => name === "Hardened");
	assert.deepEqual(createTextCheck(char, idx).kindsOf(feature), []);
});

test("another ability for attacks is on the sheet, or the note names it", () => {
	const uses = "you can use your Charisma modifier, instead of Strength or Dexterity, for the attack and damage rolls.";
	for (const ruleset of RULESETS) {
		assert.deepEqual(ofFeature(`When you attack with a weapon, ${uses}`, {ruleset}), []);
		assert.deepEqual(ofFeature(`You can touch one weapon. When you attack with that weapon, ${uses}`, {ruleset}), []);
		assert.deepEqual(ofFeature(`When you attack with a weapon that you made in a dream, ${uses}`, {ruleset}), ["attackAbility"]);
		assert.deepEqual(ofFeature("You can use your Charisma modifier instead of your Strength modifier for the check.", {ruleset}), []);
	}
});
