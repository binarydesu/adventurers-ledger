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
		assert.deepEqual(notes("You have advantage on saving throws against being charmed, and magic can't put you to sleep.", {ruleset}), [
			["save", "advantage", "against being charmed"], ["magic", "gets", "magic can't put you to sleep"],
		]);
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

test("a text about others gives nothing", () => {
	for (const text of [
		"Your allies have advantage on saving throws.",
		"All creatures in the hall are happy and have advantage on Charisma checks.",
		"If you have advantage on the attack roll, the target falls.",
		"Creatures that are friendly to you have advantage on this save.",
	]) assert.deepEqual([notes(text), sheet(text).rollMods], [[], []], text);
	assert.equal(rollsOf("You have a hat."), null);
});

test("advantage for one roll or for a time is a note, and the rolls of the sheet stay as they are", () => {
	const all = "attack,spellAttack";
	for (const [text, ...note] of [
		["You have advantage on your next attack roll this turn.", all, "advantage", "only the next attack roll this turn"],
		["Doing so gives you advantage on melee weapon attack rolls using Strength during this turn, but attack rolls against you have advantage.",
			"attack", "advantage", "only melee attacks using Strength during this turn"],
		["If you miss a creature, you have Advantage on your next attack roll against it before the end of your next turn.",
			all, "advantage", "only the next attack roll against it before the end of your next turn, if you miss a creature"],
		["You have advantage on a Dexterity (Stealth) check if you move no more than half your speed on the same turn.",
			"skill.stealth", "advantage", "if you move no more than half your speed on the same turn"],
		["When you make a Charisma (Intimidation or Persuasion) check, you can do so with advantage.", "skill.intimidation,skill.persuasion", "advantage", null],
		["As a Bonus Action, you give yourself Advantage on your next attack roll on the current turn.", all, "advantage", "only the next attack roll on the current turn"],
		["You make this attack with advantage.", all, "advantage", "only this attack"],
		["During that time, you and any friendly creatures within 30 feet of you have advantage on saving throws against being charmed.",
			"save", "advantage", "against being charmed, during that time"],
		["You can use a bonus action to run faster, and you have advantage on Dexterity saves.", "save.dex", "advantage", null],
	]) {
		for (const ruleset of RULESETS) assert.equal(sheet(text, {ruleset}).rollNotes?.length, 1, `${ruleset}: ${text}`);
		const {rollMods, rollNotes = []} = sheet(text);
		assert.deepEqual([rollMods, rollNotes.map(({targets, kind, condition}) => [targets.join(), kind, condition])], [[], [note]], text);
		assert.equal(Boolean(rollNotes[0].isOpen), note[2] === null, "without words for the time, the note says so");
	}
});

test("a skill without its ability is the same roll, so an hour with advantage on it is a switch", () => {
	for (const ruleset of RULESETS) {
		for (const skill of ["Insight", "Wisdom (Insight)"]) {
			const {states, rollNotes} = sheet(`As a bonus action, you call the moon. For 1 hour, you have advantage on ${skill} checks.`, {ruleset});
			assert.deepEqual(states.map(({changes}) => changes), [[{target: "skill.insight", mode: "advantage"}]], `${ruleset}: ${skill}`);
			assert.equal(rollNotes, undefined);
		}
	}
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
