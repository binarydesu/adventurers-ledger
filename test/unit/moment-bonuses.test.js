// The bonus that a text gives only for a moment stands on the sheet as a note, with its number. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {evaluate} from "../../shared/engine/evaluate.js";
import {createTextCheck} from "../../shared/engine/only-text.js";
import {keeperCase, runKeeper} from "../helpers/keeper.mjs";

const BOTH = ["2014", "2024"];
const ABILITIES = {method: "manual", base: {str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 16}};
const sheetOf = (features, more = {}) => runKeeper({features, ...more, char: {abilities: ABILITIES, ...more.char}}).sheet;
const notesOf = (text, more) => sheetOf([{name: "Oak Gift", entries: [].concat(text)}], more).rollNotes || [];
/** The notes as [value or kind, targets, condition]. */
const short = (text, more) => notesOf(text, more).map(({kind, value, targets, condition}) => [value ?? kind, targets.join(), condition]);

for (const ruleset of BOTH) {
	test(`${ruleset}: a roll that the character adds to a failed check is a note with the die`, () => {
		const text = "When you fail an ability check, you can roll 1d10 and add the number rolled to the check, potentially turning it into a success.";
		assert.deepEqual(notesOf(text, {ruleset}), [
			{name: "Oak Gift", targets: ["check"], kind: "bonus", value: "1d10", condition: "when you fail an ability check"},
		]);
		assert.deepEqual(short("When you fail an ability check, you can call the oak. Roll 1d6 and add the number rolled to the ability check.", {ruleset}), [
			["1d6", "check", "when you fail an ability check"],
		], "the sentence before has the condition");
	});

	test(`${ruleset}: a list of skills before the roll says which checks it is for`, () => {
		const when = "when you make an Intelligence (History or Nature) check or a Wisdom (Insight) check";
		assert.deepEqual(short(`W${when.slice(1)}, you can roll a d4 and add it to the roll.`, {ruleset}), [["1d4", "skill.history,skill.nature,skill.insight", when]]);
		assert.deepEqual(short("When you make a Charisma (Deception, Performance, or Persuasion) check, you can add 1d4 to the check.", {ruleset}), [
			["1d4", "skill.deception,skill.performance,skill.persuasion", "when you make a Charisma (Deception, Performance, or Persuasion) check"],
		]);
	});

	test(`${ruleset}: a bonus to the armor class for one attack has the number of the character`, () => {
		assert.deepEqual(short("When you are hit by an attack, you can use your reaction to add your proficiency bonus to your AC against that attack.", {ruleset}), [
			["3", "ac", "against that attack, when you are hit by an attack"],
		]);
		assert.deepEqual(short("When you move, you gain a bonus to your AC equal to your Charisma modifier until the start of your next turn.", {ruleset}), [
			["3", "ac", "until the start of your next turn, when you move"],
		]);
		assert.deepEqual(short("When you are hit by an attack, you gain a +2 bonus to your AC against that attack or a +4 bonus to your next saving throw.", {ruleset}), [
			["2", "ac", "against that attack, when you are hit by an attack"], ["4", "save", "only the next saving throw, when you are hit by an attack"],
		], "two of them in one sentence");
	});

	test(`${ruleset}: the speed and the reach for a turn are notes`, () => {
		assert.deepEqual(short("When you take the Dash action, your speed increases by 10 feet until the end of the turn.", {ruleset}), [
			["10", "speed", "until the end of the turn, when you take the Dash action"],
		]);
		assert.deepEqual(short("During your turn, your reach is 5 feet greater with any Melee weapon.", {ruleset}), [["5", "reach", "with any Melee weapon, during your turn"]]);
		const [note] = notesOf("As a bonus action, you gain a flying speed equal to twice your walking speed until the end of the current turn.", {ruleset});
		assert.deepEqual([note.kind, note.value, note.condition], ["gets", "a flying speed equal to twice your walking speed", "until the end of the current turn"]);
	});

	test(`${ruleset}: twice the proficiency bonus for some checks is a note`, () => {
		const text = "Whenever you make a Charisma check when interacting with trees, your proficiency bonus is doubled if it applies to the check.";
		assert.deepEqual(short(text, {ruleset}), [["doubled", "check.cha", "whenever you make a Charisma check when interacting with trees"]]);
	});

	test(`${ruleset}: an amount that only the player knows stays in its words`, () => {
		const [note] = notesOf("You gain a bonus to the next ability check you make within the next minute; the bonus is equal to the Piercing damage dealt.", {ruleset});
		assert.deepEqual([note.kind, note.value, note.targets], ["add", "the Piercing damage dealt", ["check"]]);
	});

	test(`${ruleset}: the die with a name has its size`, () => {
		const dice = {name: "Oak Dice", entries: ["You have four superiority dice, which are d8s."]};
		const use = {name: "Oak Step", entries: ["When you miss with an attack roll, you can expend one superiority die and add it to the attack roll."]};
		const [note] = sheetOf([dice, use], {ruleset}).rollNotes;
		assert.deepEqual([note.value, note.targets], ["1d8", ["attack", "spellAttack"]]);
		const table = {type: "table", colLabels: ["Keeper Level", "Die Size"], rows: [["3", "{@dice D6}"], ["5", "D8"]]};
		const inTable = {name: "Oak Power", entries: ["It is represented by your Psionic Energy Dice.", table]};
		const sizeAt = level => sheetOf([inTable], {ruleset, level}).classDice.map(({name, value}) => [name, value]);
		assert.deepEqual([3, 5].map(sizeAt), [[["Psionic Energy Die", "1d6"]], [["Psionic Energy Die", "1d8"]]]);
	});

	test(`${ruleset}: a value of somebody else or of a table gives no note`, () => {
		for (const text of [
			"When a creature you can see makes an attack roll, it can roll 1d6 and add the number rolled to the roll.",
			"When you rest, your steel defender gains a +2 bonus to AC until the end of the day.",
			"When you howl, each ally within 30 feet gains a +2 bonus to initiative rolls.",
			"When you rage, your speed is lowered and you lower your AC by 2 until the start of your next turn.",
		]) assert.deepEqual(notesOf(text, {ruleset}), [], text);
		const table = {type: "table", colLabels: ["d4", "Effect"], rows: [["1", "You gain a +2 bonus to AC until the end of your next turn."]]};
		assert.deepEqual(notesOf(["When you rest, roll on the table.", table], {ruleset}), []);
	});

	test(`${ruleset}: a note says when the player decides about the bonus`, () => {
		const text = "You can add 1d4 to one ability check you make, and you can do so after seeing the d20 roll but before the effects of the roll are resolved.";
		assert.deepEqual(short(text, {ruleset}), [["1d4", "check", "after seeing the d20 roll but before the effects of the roll are resolved"]]);
	});

	test(`${ruleset}: a sentence about the roll before it gives the advantage for this roll, also behind a pick of skills`, () => {
		const text = "You have proficiency in two skills of your choice. Moreover, when you make an ability check using any skill in which you have proficiency, "
			+ "you can give yourself advantage on the check before rolling the d20.";
		const [note, ...others] = notesOf(text, {ruleset});
		assert.deepEqual([note.kind, note.targets, others], ["advantage", ["check"], []]);
	});

	test(`${ruleset}: a value that the sheet has already gets no note`, () => {
		assert.deepEqual(notesOf("You gain a +1 bonus to saving throws.", {ruleset}), []);
		assert.deepEqual(notesOf("Your speed increases by 10 feet while you aren't wearing heavy armor.", {ruleset}), []);
		const shifting = sheetOf([{name: "Oak Form", entries: ["As a bonus action, you take the form of an oak for 1 minute. While in this form, you gain a +2 bonus to AC."]}], {ruleset});
		assert.equal(shifting.states.length, 1);
		assert.equal(shifting.rollNotes, undefined);
	});

	test(`${ruleset}: the count of the values only in a text knows these notes`, () => {
		const kinds = text => {
			const {char, idx} = keeperCase({features: [{name: "Oak Gift", entries: [text]}], ruleset});
			return createTextCheck(char, idx).kindsOf(evaluate(char, idx).features.find(({name}) => name === "Oak Gift"));
		};
		assert.deepEqual(kinds("When you fail a saving throw, you can roll a d4 and add it to the save as a bonus to the saving throw."), []);
		assert.deepEqual(kinds("The oak hums, which gives a bonus to your AC."), ["ac"]);
	});
}

for (const ruleset of ["2014", "2024"]) {
	test(`the condition of a bonus keeps the whole list of properties (${ruleset})`, () => {
		const text = "Your reach is 5 feet greater with any Melee weapon that lacks the Reach, Two-Handed, and Versatile properties.";
		const {rollNotes} = runKeeper({ruleset, features: [text]}).sheet;
		assert.match(rollNotes[0].condition, /Two-Handed, and Versatile properties/);
	});
}
