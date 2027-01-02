// Other words for values that the readers know: forms of partner books. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixedValues} from "../../shared/engine/fixed-values.js";
import {itemValues} from "../../shared/engine/item-values.js";
import {scoreIncreases} from "../../shared/engine/score-texts.js";
import {textProficiencies} from "../../shared/engine/text-proficiencies.js";
import {rollsOf} from "../../shared/engine/text-rolls.js";
import {momentAmountsIn} from "../../shared/engine/moment-amounts.js";
import {readLasting} from "../../shared/engine/text-states.js";
import {wordValuesIn} from "../../shared/engine/word-values.js";
import {runKeeper} from "../helpers/keeper.mjs";

const entity = text => ({name: "Oak", entries: [].concat(text)});

test("defenses, senses and speeds in other words", () => {
	const has = (text, field, value) => assert.deepEqual(fixedValues(entity(text))[field], value, text);
	has("You're immune to being charmed.", "conditionImmune", ["charmed"]);
	has("To adjust to your worse eyes, you've gained blindsight out to a range of 15 feet.", "senses", [{sense: "blindsight", feet: 15}]);
	has("Your Speed decreases by 5 feet.", "walk", -5);
	has("Your speed is reduced by 10 feet.", "walk", -10);
	has("When you rage, your speed is reduced by 10 feet.", "walk", 0);
	has("In all forms, you have Vulnerability to Piercing damage from silvered weapons.", "vulnerable", ["piercing from silvered weapons"]);
	has("You and creatures of your choice within 10 feet of you cannot be grappled or restrained.", "conditionImmune", ["grappled", "restrained"]);
	assert.deepEqual(itemValues(entity("Rules: While wearing this ring, you can't be charmed.")).defenses, [{kind: "conditionImmune", value: "charmed"}]);
});

test("a later maximum of an ability score in other words", () => {
	const gives = (entries, amounts, max) => assert.deepEqual(scoreIncreases({entries}), [{amounts, max}]);
	gives(["Your Constitution score increases by 1, but cannot increase above 20 in this way."], {con: 1}, 20);
	gives(["You gain the following features:", {type: "list", items: ["Your Strength and Dexterity scores increase by 1 to a maximum of 20."]}], {str: 1, dex: 1}, 20);
	gives([{type: "entries", name: "Ability Score Increase", entries: ["Your Strength score increases by 4, to a maximum of 30."]}], {str: 4}, 30);
	const until = ["Until your next rest, you gain the following benefits:", {type: "list", items: ["Your Strength score increases by 1 to a maximum of 20."]}];
	assert.deepEqual(scoreIncreases({entries: until}), []);
});

test("proficiencies in other words", () => {
	assert.equal(textProficiencies(entity("Choose two Skills. Gain Expertise in the chosen skills.")).anyExpertise, 2);
	const [ranged] = textProficiencies(entity("You have training with all ranged weapons (including thrown weapons and firearms).")).grants;
	assert.equal(ranged.grant.all.fromFilter, "type=simple weapon;martial weapon;ranged weapon");
});

test("advantage on the check of a sentence, and more words for values", () => {
	const note = text => rollsOf(text)?.notes.map(({targets, kind, condition}) => [targets.join(), kind, condition])[0];
	assert.deepEqual(note("When you make an ability check to recall lore, you have Advantage on the check."), ["check", "advantage", "to recall lore"]);
	assert.deepEqual(note("When you make a Charisma (Persuasion) check, you can choose to have Advantage on the check (no action required)."), ["skill.persuasion", "advantage", "when you choose it"]);
	assert.deepEqual(note("You have a +2 bonus to any roll to resist or end the Poisoned condition."), ["save", "bonus", "to resist or end the Poisoned condition"]);
	assert.deepEqual(rollsOf("When you make a Strength saving throw, you have disadvantage on the save.").changes, [{target: "save.str", mode: "disadvantage"}]);
	const words = text => wordValuesIn([text]).map(({targets, value, condition}) => [targets.join(), value, condition])[0];
	assert.deepEqual(words("When you take the Dash action, you can move an extra 10 feet."), ["speed", "move an extra 10 feet", "when you take the Dash action"]);
	assert.deepEqual(words("During the first round of each combat, your Speed is doubled."), ["speed", "is doubled", "during the first round of each combat"]);
});

test("one form for advantage on two kinds of rolls", () => {
	const both = rollsOf("You have advantage on Strength checks and on Strength saving throws.");
	assert.deepEqual(both.changes.map(({target}) => target), ["check.str", "save.str"]);
	// The last words count for both, so it stays one note.
	assert.equal(rollsOf("You have disadvantage on attack rolls and on Wisdom checks while you are in sunlight.").notes.length, 1);
});

test("an amount that the player sees on the table", () => {
	const features = ["When you regain Hit Points from Oak Wind, you gain a number of Temporary Hit Points equal to the roll's total."];
	const temp = runKeeper({features}).sheet.rollNotes.find(({kind}) => kind === "temp");
	assert.deepEqual([temp.kind, temp.value], ["temp", "the roll's total"]);
});

for (const ruleset of ["2014", "2024"]) {
	test(`${ruleset}: a ring teaches a language that no data has`, () => {
		const items = [{name: "Oak Ring", entries: ["While wearing this ring, you can read, speak, and understand Reedish."]}];
		assert.ok(runKeeper({ruleset, items}).sheet.proficiencies.languages.includes("reedish"));
		const trees = [{name: "Oak Ring", entries: ["While wearing this ring, you know Old Reed."]}];
		assert.ok(!runKeeper({ruleset, items: trees}).sheet.proficiencies.languages.includes("old reed"));
	});

	test(`${ruleset}: more dice for the sneak attack are damage of a hit`, () => {
		const features = ["Your Sneak Attack damage against that target increases by 3d6."];
		assert.equal(runKeeper({ruleset, features}).sheet.hitDamage[0].rolls[0].value, "3d6");
	});
}

test("the highest number for the damage of a spell has a note", () => {
	const [note] = wordValuesIn(["The first time you cast a spell after this drink, instead of rolling dice to determine the damage dealt, you can instead use the highest number possible for each die."]);
	assert.deepEqual([note.targets, note.value], [["damage"], "use the highest number possible for each die"]);
});

test("the flaw of an item counts also when a use of the item before it ends", () => {
	const flaw = {type: "entries", name: "Flaw", entries: ["The oak makes you soft. You have disadvantage on Charisma (Intimidation) checks and take a -5 penalty to initiative rolls."]};
	const entries = ["If an attacker makes an attack against you while you're holding the oak, you can use your reaction to impose disadvantage on the attack roll.", flaw];
	const {states, always} = readLasting({name: "Oak", entries});
	assert.deepEqual(states, []);
	assert.deepEqual(always.notes.map(({targets, kind}) => [targets, kind]), [[["skill.intimidation"], "disadvantage"]]);
});

test("a second value of an item behind its armor class is a sentence of its own", () => {
	const amounts = text => momentAmountsIn(itemValues(entity(text)).texts, {}).map(({kind, value}) => [kind, value]);
	assert.deepEqual(amounts("While holding this oak, you receive a +5 bonus to AC and gain 5 temporary hit points, which last until you rest."), [["temp", "5"]]);
	assert.deepEqual(amounts("While worn, it gives you +1 to AC, and it can be used as a martial melee weapon that deals 1d4 bludgeoning damage."), [["harm", "1d4 bludgeoning"]]);
});
