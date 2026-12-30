// What the texts say about rolls: advantage that always counts changes the rolls, and the rest is a note for the player.
// Carrying capacity is here too. All texts are made up.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper as run} from "../helpers/keeper.mjs";
import {adjustRoll} from "../../shared/engine/roll-mods.js";
import {newState} from "../../shared/character.js";
import {rollsOf} from "../../shared/engine/text-rolls.js";

const RULESETS = ["2014", "2024"];
const sheet = (text, more = {}) => run({features: [[text].flat()], ...more}).sheet;
const notes = (text, more) => (sheet(text, more).rollNotes || []).map(({targets, kind, condition, value}) => [targets.join(), kind, value ?? condition]);
const modeOf = (of, ...tags) => adjustRoll({expression: "1d20", tags}, of.rollMods).mode;

test("advantage without a condition changes the roll, in both rules", () => {
	for (const ruleset of RULESETS) {
		const found = sheet("You have advantage on initiative rolls and Strength (Athletics) checks.", {ruleset});
		assert.deepEqual([modeOf(found, "initiative"), modeOf(found, "check", "skill.athletics"), modeOf(found, "check", "skill.arcana")], ["advantage", "advantage", "normal"]);
		assert.equal("rollNotes" in found, false);
	}
	for (const [text, ...tags] of [
		["Your instincts are so honed that you have advantage on initiative rolls.", "initiative"],
		["You have advantage on Dexterity saving throws unless you have the incapacitated condition.", "save", "save.dex"],
		["You have resistance to cold damage, and you have advantage on all Wisdom saving throws.", "save", "save.wis"],
		["You have advantage on Death Saving Throws.", "deathSave"],
		["You have advantage on Strength-based ability checks.", "check", "check.str"],
	]) assert.equal(modeOf(sheet(text), ...tags), "advantage", text);
});

test("advantage adds 5 to a passive value, and advantage with a condition does not", () => {
	for (const ruleset of RULESETS) {
		const passive = text => sheet(text, {ruleset}).passives.perception;
		assert.equal(passive("You have advantage on Wisdom (Perception) checks.") - passive("You glow."), 5, ruleset);
		const poisoned = text => sheet(text, {ruleset, char: {state: {...newState(), conditions: ["poisoned|phb"]}}}).passives.perception;
		assert.equal(poisoned("You glow.") - passive("You glow."), -5, ruleset);
		assert.equal(poisoned("You have advantage on Wisdom (Perception) checks."), passive("You glow."), "both cancel each other");
		assert.equal(passive("You have advantage on Wisdom (Perception) checks that rely on sight."), passive("You glow."), ruleset);
	}
});

test("advantage with a condition is a note, because the player decides", () => {
	for (const ruleset of RULESETS) {
		assert.deepEqual(notes("You have advantage on saving throws against being charmed, and magic can't put you to sleep.", {ruleset}), [["save", "advantage", "against being charmed"]]);
	}
	assert.deepEqual(notes("While Bloodied, you have Advantage on attack rolls."), [["attack,spellAttack", "advantage", "while Bloodied"]]);
	assert.equal(modeOf(sheet("While Bloodied, you have Advantage on attack rolls."), "attack"), "normal");
});

test("the lowest roll and the rolls that the player repeats are notes", () => {
	const all = "attack,spellAttack,check,save";
	for (const [text, ...note] of [
		["Whenever you make an ability check that lets you add your proficiency bonus, you can treat a d20 roll of 9 or lower as a 10.", "proficient", "lowest", 10],
		["When you make a Charisma (Persuasion) or Charisma (Deception) check, you can treat a d20 roll of 9 or lower as a 10.", "skill.persuasion,skill.deception", "lowest", 10],
		["When you roll a 1 on the d20 for an attack roll, ability check, or saving throw, you can reroll the die and must use the new roll.", "attack,spellAttack,check,save", "lucky", null],
		["When you roll a 1 on the d20 of a D20 Test, you can reroll the die, and you must use the new roll.", all, "lucky", null],
		["If you fail a saving throw, you can reroll it with a bonus.", "save", "failed", null],
	]) assert.deepEqual(notes(text), [note], text);
});

test("a text about others, about one roll or about something that the player starts gives nothing", () => {
	for (const text of [
		"You have advantage on your next attack roll this turn.",
		"Your allies have advantage on saving throws.",
		"All creatures in the hall are happy and have advantage on Charisma checks.",
		"As a bonus action, you become one with the dark. You gain advantage on Dexterity (Stealth) checks.",
		"You can use a bonus action to run faster, and you have advantage on Dexterity saving throws.",
		"For 1 minute, you have advantage on saving throws.",
	]) assert.deepEqual([notes(text), sheet(text).rollMods], [[], []], text);
	assert.equal(rollsOf("You have a hat."), null);
});

test("an item gives its advantage only while it is in use", () => {
	const entries = ["While you wear this cloak, you have advantage on Dexterity (Stealth) checks, and you have advantage on saving throws against spells."];
	const cloak = {wondrous: true, entries};
	const on = run({items: [cloak]}).sheet;
	assert.deepEqual([modeOf(on, "check", "skill.stealth"), on.rollNotes.map(({name, condition}) => [name, condition])], ["advantage", [["Item 0", "against spells"]]]);
	const off = run({items: [cloak], char: {inventory: [{id: "i0", ref: "item 0|hb", qty: 1, equipped: false}]}}).sheet;
	assert.deepEqual([modeOf(off, "check", "skill.stealth"), "rollNotes" in off], ["normal", false]);
});

test("a species or a feature raises the carrying capacity", () => {
	const text = "You count as one size larger when determining your carrying capacity and the weight you can push, drag, or lift.";
	const abilities = {method: "manual", base: {str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10}};
	const capacity = (species, features = []) => ruleset => run({species, features, ruleset, char: {abilities}}).sheet.carry.capacity;
	const build = {entries: [{name: "Broad Back", entries: [text]}]};
	for (const ruleset of RULESETS) {
		assert.equal(capacity({})(ruleset), 150);
		assert.equal(capacity(build)(ruleset), 300);
		assert.equal(capacity({...build, size: ["S"]})(ruleset), 150, "a Medium creature carries as much as a Small one");
		assert.equal(capacity({}, [["Your carrying capacity (including maximum load and maximum lift) is doubled, and you have advantage on Strength checks made to push objects."]])(ruleset), 300);
	}
});
