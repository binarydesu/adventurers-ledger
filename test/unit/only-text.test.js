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
		assert.deepEqual(ofFeature("You gain the benefit below. Your hit point maximum increases by the age of the oak.", {ruleset}), ["hp"]);
		assert.deepEqual(ofFeature("The oak hums, which gives a bonus to your AC.", {ruleset}), ["ac"]);
		assert.deepEqual(ofFeature("When your ally hits a creature, the ally deals an extra 1d6 damage.", {ruleset}), ["damage"]);
	}
});

test("a value that the sheet has from the feature is not only text", () => {
	const applied = [
		"Your speed increases by 10 feet.", "You have resistance to fire damage.", "You gain a +2 bonus to initiative.", "You have darkvision with a range of 60 feet.",
		"You have advantage on initiative rolls.", "You have advantage on saving throws against poison.",
		"You gain proficiency in the Stealth skill.", "You can add your Wisdom modifier to your initiative rolls.",
		"Until the end of the turn, you gain a +2 bonus to AC.", "While you glow, your speed increases by 10 feet.",
		"When you hit a creature, the attack deals an extra 1d6 damage.", "You have advantage on your next attack roll.",
		"While you glow, you have resistance to fire damage.",
		"When your beast hits a creature, the beast deals an extra 1d6 damage.",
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
		assert.deepEqual(ofTrait("Your hit point maximum increases by the age of the oak.", {speed: 40}), {Trait: ["hp"]});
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

test("the check tells the values on the sheet, in the text and behind a Decision apart", () => {
	const features = [
		{name: "Both", entries: ["You have resistance to fire damage. The oak hums, which gives a bonus to your AC."]},
		{name: "Pick", entries: ["You gain proficiency in one of the following skills of your choice: Arcana or History. The oak hums, which gives a bonus to your AC."]},
		{name: "Story", entries: ["You remember the names of all birds."]},
	];
	for (const ruleset of RULESETS) {
		const {char, idx} = keeperCase({features, ruleset});
		const check = createTextCheck(char, idx);
		const of = name => check.valuesOf(evaluate(char, idx).features.find(f => f.name === name));
		assert.deepEqual(of("Both"), {promised: ["ac", "resist"], missing: ["ac"], behindDecision: []});
		assert.deepEqual(of("Pick"), {promised: ["ac", "proficiency"], missing: [], behindDecision: ["proficiency", "ac"]});
		assert.deepEqual(of("Story"), {promised: [], missing: [], behindDecision: []});
	}
});

/** The counters of the sheet as one more kind of values. */
const COUNTERS = {kinds: {rest: {form: /\bfinish a long rest\b/i, facets: ["counters"]}}, facets: {counters: sheet => sheet.resources.map(({name, max}) => [name, max])}};

test("the check takes more kinds of values, with the parts of the sheet that show them", () => {
	const features = [
		{name: "Counted", entries: ["You can sing a number of times equal to your proficiency bonus, and you regain all expended uses when you finish a long rest."]},
		{name: "Uncounted", entries: ["The moss on your boots grows when you finish a long rest."]},
	];
	const {char, idx} = keeperCase({features});
	const check = createTextCheck(char, idx, COUNTERS);
	const of = name => check.valuesOf(evaluate(char, idx).features.find(f => f.name === name)).missing;
	assert.deepEqual([of("Counted"), of("Uncounted")], [[], ["rest"]]);
});

test("a value counts as applied when a version of the species or an option gives it", () => {
	const entries = [trait("You gain a +2 bonus to initiative.")];
	const option = {name: "Ember Skin", source: "HB", featureType: ["EI"], entries: ["You have resistance to cold damage. The oak hums, which gives a bonus to your AC."]};
	const change = data => {
		const version = {name: "Folk; Ember", source: "HB", size: ["M"], speed: 30, entries, _versionOf: {name: "Folk", source: "HB"}};
		data.race.push(version, {...version, name: "Folk; Frost"});
		data.optionalfeature.push(option);
	};
	for (const ruleset of RULESETS) {
		const char = {choices: {"species:version": "folk; ember|hb"}, pools: {"extra:options": ["ember skin|hb"]}};
		assert.deepEqual(onlyText({ruleset, species: {entries}, change, char}), {"Ember Skin": ["ac"]});
	}
});

test("a feature that the class gives again at a later level counts as applied", () => {
	const again = level => ({name: "Song", level, entries: ["You can sing a number of times equal to your proficiency bonus, and you regain all expended uses when you finish a long rest."]});
	for (const ruleset of RULESETS) {
		const {char, idx} = keeperCase({ruleset, features: [again(1), again(5)]});
		const check = createTextCheck(char, idx, COUNTERS);
		const songs = evaluate(char, idx).features.filter(({name}) => name === "Song");
		assert.deepEqual(songs.map(song => check.valuesOf(song).missing), [[], []]);
	}
});

test("a value that counts only in a Wild Shape form is on the sheet of the form", () => {
	for (const ruleset of RULESETS) {
		const inForm = "While in a Wild Shape form, you can add your Wisdom modifier to your Constitution saving throws.";
		assert.deepEqual(ofFeature(inForm, {ruleset}), [], ruleset);
		assert.deepEqual(ofFeature(["While in a Wild Shape form, you gain the following benefits.", trait("You gain a +2 bonus to AC.")], {ruleset}), [], ruleset);
		assert.deepEqual(ofFeature("While you are in a Wild Shape form and angry, the moon gives a bonus to your AC.", {ruleset}), ["ac"], ruleset);
	}
});

test("a value of one option of a Mode is on the sheet", () => {
	const armor = {type: "entries", name: "Oak Armor", entries: ["Choose one of the following models:",
		{type: "entries", name: "Guard", entries: ["You gain a +1 bonus to AC."]}, {type: "entries", name: "Scout", entries: ["Your speed increases by 5 feet."]}]};
	for (const ruleset of RULESETS) assert.deepEqual(onlyText({features: [armor], ruleset}), {}, ruleset);
});

test("what a feature lets the player pick, and what a pick changes", () => {
	const entries = ["Choose one of the following options:", {type: "list", items: [
		{type: "item", name: "Bark", entry: "You have resistance to fire damage."}, {type: "item", name: "Roots", entry: "Your speed increases by 10 feet."},
	]}];
	for (const ruleset of RULESETS) {
		const {char, idx} = keeperCase({ruleset, features: [{name: "Gift", entries}, {name: "Plain", entries: ["You glow."]}]});
		const check = createTextCheck(char, idx);
		const [gift, plain] = ["Gift", "Plain"].map(name => evaluate(char, idx).features.find(one => one.name === name));
		const [{char: probe, choices: [choice], picks}] = check.openedBy(gift);
		assert.deepEqual([choice.options.map(({label}) => label), picks], [["Bark", "Roots"], []]);
		assert.ok(check.openedBy(plain).every(({choices, pools}) => !choices.length && !pools.length));
		const kinds = value => check.kindsBetween(probe, {...probe, choices: {...probe.choices, [choice.id]: [value]}});
		assert.deepEqual(choice.options.map(({value}) => kinds(value)), [["resist"], ["speed"]]);
	}
});
