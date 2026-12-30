// The numbers of a character behind the formulas in the text of a feature, with an invented class.
import {test} from "node:test";
import assert from "node:assert/strict";
import {aboutFeature, numbersOf, withNumbers} from "../../shared/engine/text-numbers.js";
import {runKeeper} from "../helpers/keeper.mjs";

/** Level 6: proficiency bonus 3. Strength +1, Dexterity +2, Constitution +3, Intelligence 0, Wisdom +4, Charisma -1. */
const ABILITIES = {method: "manual", base: {str: 12, dex: 14, con: 16, int: 10, wis: 18, cha: 8}};
const CASTER = {casterProgression: "full", cantripProgression: Array(20).fill(2), spellcastingAbility: "wis"};
const keeper = (opts = {}) => runKeeper({cls: CASTER, char: {abilities: ABILITIES}, ...opts});

/** The text of the first feature of the class with its numbers in brackets. */
function shown (text, opts) {
	const {features, sheet} = keeper({features: [text], ...opts});
	const feature = features.find(f => f.name === "Feature 0");
	const [first] = withNumbers(feature.entries, aboutFeature(feature, sheet));
	return typeof first === "string" ? first.replace(/\{@sheetNumber ([^}]*)\}/g, "[$1]") : first;
}

const same = text => [text, text];

for (const ruleset of ["2014", "2024"]) {
	const check = (name, cases, opts = {}) => test(`${name}, ${ruleset}`, () => {
		for (const [text, expected] of cases) assert.equal(shown(text, {ruleset, ...opts}), expected);
	});

	check("a save DC has its number", [
		["It makes a save (DC 8 + your proficiency bonus + your Wisdom modifier) or falls.", "It makes a save (DC 8 + your proficiency bonus + your Wisdom modifier [15]) or falls."],
		["The DC equals 8 plus your Dexterity modifier and Proficiency Bonus.", "The DC equals 8 plus your Dexterity modifier and Proficiency Bonus [13]."],
		["It must save against your spell save DC.", "It must save against your spell save DC [15]."],
		["It must save against your keeper spell save DC.", "It must save against your keeper spell save DC [15]."],
		["The DC is 8 + your proficiency bonus + your Strength or Dexterity modifier (your choice).",
			"The DC is 8 + your proficiency bonus + your Strength or Dexterity modifier [13] (your choice)."],
		["DC 8 plus your Strength modifier and {@variantrule Proficiency Bonus|XPHB}.", "DC 8 plus your Strength modifier and {@variantrule Proficiency Bonus|XPHB} [12]."],
	]);

	check("healing, temporary hit points and damage have their number", [
		["You regain hit points equal to {@dice 1d10} + your keeper level.", "You regain hit points equal to {@dice 1d10} + your keeper level [1d10 + 6]."],
		["You gain temporary hit points equal to half your level (round up).", "You gain temporary hit points equal to half your level [3] (round up)."],
		["It takes fire damage equal to twice your proficiency bonus.", "It takes fire damage equal to twice your proficiency bonus [6]."],
		["You regain hit points equal to the roll plus your Constitution modifier.", "You regain hit points equal to the roll plus your Constitution modifier [+ 3]."],
		["Roll a number of d6s equal to your proficiency bonus.", "Roll a number of d6s equal to your proficiency bonus [3d6]."],
		["The pool has five times your Keeper level hit points.", "The pool has five times your Keeper level [30] hit points."],
	]);

	check("a minimum counts", [
		["You gain a bonus equal to your Charisma modifier (minimum of +1).", "You gain a bonus equal to your Charisma modifier [1] (minimum of +1)."],
		["You can do so a number of times equal to your Charisma modifier (minimum of once).", "You can do so a number of times equal to your Charisma modifier [0] (minimum of once)."],
	]);

	check("a formula with an unknown part has no number", [
		same("You regain hit points equal to your level plus the level of the spell."),
		same("Your hit point maximum increases by twice your level when you gain this feat."),
		same("It takes damage equal to your Wizard level."),
		same("You take the damage plus your Wisdom modifier."),
		same("Its hit points equal the beast's level plus its Wisdom modifier."),
		same("Your Wisdom score increases by 1 and your Dexterity score increases by 1."),
		same("You use your Wisdom modifier and not your Strength modifier for this attack."),
	]);

	test(`the save DC that a feature names counts for the other features, ${ruleset}`, () => {
		const formula = {type: "abilityDc", name: "Moss", attributes: ["con"]};
		const {features, sheet} = keeper({ruleset, features: [{entries: [formula]}, "It saves against your moss save DC."]});
		const own = name => features.find(f => f.name === name);
		assert.equal(withNumbers(own("Feature 0").entries, aboutFeature(own("Feature 0"), sheet))[0].value, 14);
		assert.equal(withNumbers(own("Feature 1").entries, aboutFeature(own("Feature 1"), sheet))[0], "It saves against your moss save DC {@sheetNumber 14}.");
	});

	test(`a feat takes the ability that it has increased, ${ruleset}`, () => {
		const change = data => data.feat.push({
			name: "Mossy", source: "HB", edition: ruleset === "2024" ? "one" : "classic", ability: [{wis: 1}],
			entries: ["The DC equals 8 plus the modifier of the ability increased by this feat and your Proficiency Bonus."],
		});
		const {features, sheet} = keeper({ruleset, change, char: {abilities: ABILITIES, pools: {"extra:feats": ["mossy|hb"]}}});
		const feat = features.find(f => f.name === "Mossy");
		assert.match(withNumbers(feat.entries, aboutFeature(feat, sheet))[0], /Proficiency Bonus \{@sheetNumber 15\}\.$/);
	});

	test(`a row names what its numbers are, ${ruleset}`, () => {
		const text = "Each creature makes a Dexterity saving throw (DC 8 plus your Wisdom modifier and Proficiency Bonus). "
			+ "You regain Hit Points equal to 1d8 plus your Wisdom modifier. You gain Temporary Hit Points equal to your level. "
			+ "It takes Fire damage equal to 2d6 plus your level. You reduce the damage by 1d10 plus your level. You can do this a number of times equal to your Proficiency Bonus.";
		const {features, sheet} = keeper({ruleset, features: [text]});
		assert.deepEqual(numbersOf(features.find(f => f.name === "Feature 0").entries, {owner: sheet.textOwner, classKey: "keeper|hb"}), [
			{kind: "dc", text: "15", ability: "dex"}, {kind: "healing", text: "1d8 + 4"}, {kind: "temp", text: "6"}, {kind: "damage", text: "2d6 + 6"},
			{kind: "reduction", text: "1d10 + 6"},
		]);
	});
}

test("texts with strange data give no error and no number", () => {
	const {sheet} = keeper();
	const about = aboutFeature({}, sheet);
	for (const entries of [null, undefined, 7, [null], [{type: "abilityDc", attributes: ["luck"]}], [{type: "abilityDc", attributes: 3}], ["{@", "{@dc"]]) {
		assert.deepEqual(withNumbers(entries, about), entries);
	}
	assert.deepEqual(numbersOf([{type: "statblock", entries: ["DC 8 plus your Wisdom modifier"]}], about), []);
});
