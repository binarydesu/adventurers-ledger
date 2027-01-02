// The values that a text gives only under a condition stand on the sheet as notes, with the words of the condition. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";

const both = (name, run) => ["2014", "2024"].forEach(ruleset => test(`${name} (${ruleset})`, () => run(ruleset)));
const sheetOf = (ruleset, entries, more = {}) => runKeeper({ruleset, features: [{name: "Oak Gift", entries: [entries].flat()}], ...more}).sheet;
/** The notes as [target, value, condition]. */
const notes = (ruleset, entries, more) => (sheetOf(ruleset, entries, more).rollNotes || [])
	.map(({targets, value, kind, condition}) => [targets.join(), value ?? kind, condition]);

both("a defense, a sense or a speed for a moment is a note with its time", ruleset => {
	assert.deepEqual(notes(ruleset, "While you wear the bark, you have resistance to fire damage."), [["resist", "resistance to fire damage", "while you wear the bark"]]);
	assert.deepEqual(notes(ruleset, "While underground, you have tremorsense 30 ft."), [["sense", "tremorsense 30 ft", "while underground"]]);
	assert.deepEqual(notes(ruleset, "When you drink the sap, you gain a climbing speed of 20 feet until you finish a rest."), [
		["speed", "a climbing speed of 20 feet", "until you finish a rest, when you drink the sap"],
	]);
});

both("damage, a save, an ability check and an attack for a moment are notes", ruleset => {
	const [[target, value, condition]] = notes(ruleset, "When you stand below an oak, you can add your proficiency bonus to your saving throws.");
	assert.equal(target, "save");
	assert.match(`${value} ${condition}`, /proficiency bonus.*when you stand below an oak|^3 when you stand below an oak/);
	assert.ok(notes(ruleset, "While you wear the bark, your reach increases by 5 feet.").some(([of]) => of === "reach"));
	assert.ok(notes(ruleset, "While you wear the bark, your hit point maximum increases by 7.").some(([of]) => of === "hp"));
});

both("a value of somebody else is no note", ruleset => {
	for (const text of [
		"While the oak stands, creatures that are friendly to you have resistance to fire damage.",
		"When a creature enters the grove, the target has immunity to poison damage.",
		"While you are in the grove, an ally has darkvision out to 60 feet.",
	]) assert.deepEqual(notes(ruleset, text), [], text);
});

both("one benefit of several is a note that says so", ruleset => {
	const list = {type: "list", items: ["You have resistance to cold damage.", "You have a swimming speed of 30 feet."]};
	assert.deepEqual(notes(ruleset, ["You gain one of the following benefits of your choice:", list]), [
		["resist", "resistance to cold damage", "if you choose it"],
		["speed", "a swimming speed of 30 feet", "if you choose it"],
	]);
});

both("a value that always counts is a number and no note", ruleset => {
	const sheet = sheetOf(ruleset, "You have resistance to fire damage. You have darkvision out to a range of 60 feet.");
	assert.deepEqual(sheet.rollNotes || [], []);
	assert.deepEqual(sheet.resist, ["fire"]);
	assert.equal(sheet.senses.darkvision, 60);
});

both("an immunity against no damage and no condition stands on the sheet in its words", ruleset => {
	for (const [text, words] of [["You are immune to being magically aged.", "being magically aged"], ["You have immunity to {@spell Magic Missile}.", "magic missile"]]) {
		assert.ok(sheetOf(ruleset, text).immune.includes(words), text);
	}
});

both("a resistance that the character has already becomes an immunity when the text says so", ruleset => {
	const text = "You have resistance to necrotic damage. If you already have resistance to necrotic damage, you gain immunity instead.";
	const twice = runKeeper({ruleset, features: [{name: "Old Oak", entries: ["You have resistance to necrotic damage."]}, {name: "Oak Gift", entries: [text]}]}).sheet;
	assert.deepEqual(twice.immune, ["necrotic"]);
	const once = sheetOf(ruleset, text);
	assert.deepEqual([once.resist, once.immune], [["necrotic"], []]);
});

both("the player picks the damage type of a resistance from a list", ruleset => {
	const {sheet, choices} = runKeeper({ruleset, features: [
		{name: "Oak Gift", entries: ["You have resistance to two of the following damage types of your choice: acid, cold, fire, or thunder."]},
	]});
	assert.deepEqual(sheet.resist, []);
	const {count, options} = choices.find(({id}) => id.includes("oak-gift"));
	assert.deepEqual([count, options.map(({value}) => value)], [2, ["acid", "cold", "fire", "thunder"]]);
});

both("a bonus to a list of checks and saving throws counts for each of them", ruleset => {
	const base = sheetOf(ruleset, "You like oaks.");
	const sheet = sheetOf(ruleset, "You gain a bonus to Intelligence checks, Wisdom (Perception) checks, and Intelligence saving throws equal to half your proficiency bonus.");
	assert.equal(sheet.saves.int.total - base.saves.int.total, 1);
	assert.equal(sheet.saves.wis.total, base.saves.wis.total);
	assert.equal(sheet.skills.perception.total - base.skills.perception.total, 1);
	assert.equal(sheet.skills.arcana.total - base.skills.arcana.total, 1);
	assert.equal(sheet.skills.insight.total, base.skills.insight.total);
});

both("natural armor counts in each wording of its formula", ruleset => {
	const abilities = {method: "manual", base: {str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 10}};
	for (const text of [
		"When you aren't wearing any armor, your base Armor Class equals 13 plus your Dexterity modifier.",
		"When you aren't wearing armor, your AC is 13 + your Dexterity modifier.",
	]) {
		const {sheet} = runKeeper({ruleset, species: {entries: [{type: "entries", name: "Natural Armor", entries: [text]}]}, char: {abilities}});
		assert.equal(sheet.ac.value, 15, text);
		assert.equal(sheet.rollNotes, undefined, "the number says it all");
	}
});

both("words that say nothing without the text, or that count already, are no note", ruleset => {
	for (const text of [
		"Choose a skill. If you lack proficiency in it, you gain proficiency in it.",
		"Once per turn, you can deal more damage if you have advantage on the attack roll.",
		"When an ally hits a creature, the ally can add your proficiency bonus to the damage it deals.",
		"Whenever the spirit makes two attacks against the same target, its claws deal an extra 1d6 damage.",
	]) assert.deepEqual(notes(ruleset, text), [], text);
});

test("an ability score that changes only for a time is a note, and the score stays", () => {
	for (const ruleset of ["2014", "2024"]) {
		const text = "When you fell a tree, your Strength score increases by 2 until the next dawn.";
		const [plain, {scores, rollNotes}] = [[], [{name: "Oak Gift", entries: [text]}]].map(features => runKeeper({ruleset, features}).sheet);
		assert.deepEqual(rollNotes.map(({targets}) => targets), [["score"]], ruleset);
		assert.equal(scores.str, plain.scores.str);
	}
});
