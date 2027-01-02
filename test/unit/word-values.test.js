// The abilities that a text gives in words, and what it adds to the dice of a roll, stand on the sheet as notes. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";

const both = (name, run) => ["2014", "2024"].forEach(ruleset => test(`${name} (${ruleset})`, () => run(ruleset)));
const KEEPER = {abilities: {method: "manual", base: {str: 16, dex: 10, con: 12, int: 14, wis: 10, cha: 10}}};
const sheetOf = (ruleset, entries, more = {}) => runKeeper({ruleset, char: KEEPER, features: [{name: "Oak Gift", entries: [entries].flat()}], ...more}).sheet;
/** The notes as [target, value, condition]. */
const notes = sheet => (sheet.rollNotes || []).map(({targets, value, condition}) => [targets.join(), value, condition]);
const first = (ruleset, entries, more) => notes(sheetOf(ruleset, entries, more))[0];

both("senses, languages and magic in words are notes", ruleset => {
	for (const [text, target, value] of [
		["You can see normally in darkness, both magical and nonmagical, to a distance of 90 feet.", "sight", "see normally in darkness, both magical and nonmagical, to a distance of 90 feet"],
		["You are aware of the location of any creature that isn't behind total cover within 20 feet of you.", "sight",
			"aware of the location of any creature that isn't behind total cover within 20 feet of you"],
		["You understand all spoken languages.", "language", "understand all spoken languages"],
		["You can communicate telepathically with any creature within 40 feet of you.", "language", "communicate telepathically with any creature within 40 feet of you"],
		["Magic can't put you to sleep.", "magic", "magic can't put you to sleep"],
	]) assert.deepEqual(first(ruleset, text), [target, value, null], text);
});

both("an ability in words that is a condition or belongs to another creature is no note", ruleset => {
	for (const text of [
		"If you can see invisible creatures, the grove hums.",
		"The target can see through the dark of the grove.",
		"As an action, you sense the presence of any creature in the grove.",
	]) assert.deepEqual(notes(sheetOf(ruleset, text)), [], text);
});

both("rules for Hit Dice are notes with the state that they need", ruleset => {
	const item = {entries: ["While wearing this charm, whenever you roll a Hit Die to regain hit points, double the number of hit points it restores."]};
	assert.deepEqual(first(ruleset, "The oak hums.", {items: [item]}).slice(0, 2), ["hitDice", "double the number of hit points it restores"]);
});

both("what a feature adds to the dice of a roll has the number of the character", ruleset => {
	const spell = "When you cast a keeper spell, roll a d6, and you gain a bonus to one damage or healing roll of the spell equal to the number rolled.";
	const {rollNotes = [], hitDamage} = sheetOf(ruleset, spell);
	assert.ok(rollNotes.some(({value}) => value === "+1d6 to one damage or healing roll of the spell") || hitDamage[0].rolls[0].value === "1d6");
	assert.deepEqual(first(ruleset, "When you hit with the bark, you can roll one additional damage die.")?.slice(0, 2), ["damage", "one more damage die"]);
	const again = sheetOf(ruleset, "When you fail a saving throw, you can use your reaction to reroll it with a bonus equal to your proficiency bonus.");
	assert.ok(notes(again).some(([target, value]) => target === "save" && value === "reroll it with +3"));
});

both("dice that a spell slot buys are a note", ruleset => {
	const text = "When you hit a creature with a melee attack, you can expend one spell slot to burn it. "
		+ "The extra damage is 2d8 for a 1st-level spell slot, plus 1d8 for each spell level higher than 1st.";
	assert.deepEqual(first(ruleset, text)?.slice(0, 2), ["damage", "extra damage of 2d8 for a 1st-level spell slot, plus 1d8 for each spell level higher than 1st"]);
});

both("the total of a roll is at least a score", ruleset => {
	const sheet = sheetOf(ruleset, "If your total for a Strength check is less than your Strength score, you can use that score in place of the total.");
	assert.deepEqual(sheet.rollNotes.map(({targets, kind, value}) => [targets.join(), kind, value]), [["check.str", "atLeast", 16]]);
});

both("the lowest roll counts in more wordings", ruleset => {
	for (const text of [
		"Whenever you make an Intelligence check, you may treat any roll of 7 or lower on the d20 as an 8.",
		"If you make an Intelligence check, you can change a roll of 7 or lower to an 8.",
	]) assert.deepEqual(sheetOf(ruleset, text).rollNotes?.map(({targets, kind, value}) => [targets.join(), kind, value]), [["check.int", "lowest", 8]], text);
});

both("what the character shares with allies counts for the character", ruleset => {
	assert.deepEqual(first(ruleset, "You and your allies have half cover while in the shade of the oak.")?.slice(0, 2), ["ac", "half cover"]);
	assert.deepEqual(sheetOf(ruleset, "You and friendly creatures within 10 feet of you can't be frightened while you are conscious.").conditionImmune, ["frightened"]);
});

both("a bonus that a use of a feature gives to a roll is a note", ruleset => {
	const text = "When you make an attack roll, you can expend one use of your Oak Gift and give that roll a +7 bonus.";
	assert.deepEqual(first(ruleset, text)?.slice(0, 2), ["attack,spellAttack", "7"]);
});

both("an item gives advantage also in the words of its wearer", ruleset => {
	const mode = (entry, name) => {
		const sheet = runKeeper({ruleset, items: [{name: "Oak Crown", entries: [entry]}]}).sheet;
		return [...(sheet.rollMods || []), ...(sheet.rollNotes || [])].filter(one => one.name === "Oak Crown" && one.targets.includes(name)).map(one => one.mode || one.kind);
	};
	assert.deepEqual(mode("While wearing this crown, a creature has advantage on initiative rolls.", "initiative"), ["advantage"]);
	assert.deepEqual(mode("Using a crook grants advantage to Strength checks where the hook can help.", "check.str"), ["advantage"]);
});

both("a magic item can raise the proficiency bonus", ruleset => {
	const pb = item => runKeeper({ruleset, items: [item]}).sheet.pb;
	assert.equal(pb({bonusProficiencyBonus: "+1"}) - pb({}), 1);
});

both("an item teaches a language in more wordings", ruleset => {
	const change = data => data.language.push({name: "Barkish", source: "HB", type: "standard", dialects: ["Twiggish"]});
	const languages = entries => runKeeper({ruleset, change, items: [{entries}]}).sheet.proficiencies.languages.map(one => one.toLowerCase());
	for (const text of [
		"You can speak and understand Barkish.", "While you carry it, you gain the ability to speak and understand the Barkish language.",
		"While wearing it, you have resistance to fire damage, and you can understand and speak Barkish.",
		"The rod has 5 charges. You can expend 2 charges to light it. You can also speak and understand Barkish.",
	]) assert.ok(languages([text]).includes("barkish"), text);
	assert.ok(languages(["You can speak Twiggish fluently."]).includes("twiggish"));
	for (const text of ["The rod can speak and understand Barkish.", "As an action, you turn into a tree for 1 hour. You can speak and understand Barkish."]) {
		assert.ok(!languages([text]).includes("barkish"), text);
	}
});
