// Casting from the sheet: the choices of a cast, what it spends, and the dice at a slot level.
import {test} from "node:test";
import assert from "node:assert/strict";
import {addDice, applyCast, canRitual, castChoices, defaultChoice, spellRolls} from "../../shared/engine/casting.js";
import {ritualRule} from "../../shared/engine/spell-list.js";
import {newState} from "../../shared/character.js";

const sheet = (extra = {}) => ({spellcasting: {slots: [4, 3, 0, 0, 0, 0, 0, 0, 0], pact: null}, resources: [], ...extra});
const chosen = {key: "bolt|tst", from: null, usage: []};
const granted = (usage, type = "species") => ({key: "bolt|tst", from: {type, name: "Origin"}, usage});
const bolt = {name: "Bolt", level: 1};
const ids = result => result.choices.map(c => c.id);
const choicesFor = (row, extra = {}) => castChoices({spell: bolt, row, sheet: sheet(), state: newState(), ruleset: "2024", ...extra});

test("a level 1 spell cast with a level 2 slot lowers the free level 2 slots by one", () => {
	const state = newState();
	const {choices} = castChoices({spell: bolt, row: chosen, sheet: sheet(), state, ruleset: "2024"});
	assert.equal(defaultChoice(choices).id, "slot:1", "the lowest slot is the first choice");
	applyCast(state, choices.find(c => c.id === "slot:2"), {key: "bolt|tst", concentration: false});
	assert.deepEqual(state.slotsUsed.slice(0, 3), [0, 1, 0]);
	const after = castChoices({spell: bolt, row: chosen, sheet: sheet(), state, ruleset: "2024"});
	assert.equal(after.choices.find(c => c.id === "slot:2").left, 2);
});

test("a spent slot is not offered, and with no free slot nothing is selected", () => {
	const state = {...newState(), slotsUsed: [4, 3, 0, 0, 0, 0, 0, 0, 0]};
	const result = castChoices({spell: bolt, row: chosen, sheet: sheet(), state, ruleset: "2024"});
	assert.deepEqual(ids(result), ["dice"]);
	assert.equal(result.slotsFit, true);
	assert.equal(defaultChoice(result.choices), null);
});

test("pact slots fit up to their level, and come before a slot of the same level", () => {
	const pactSheet = sheet({spellcasting: {slots: [2, 0, 0, 0, 0, 0, 0, 0, 0], pact: {count: 2, level: 1}}});
	const state = newState();
	const {choices} = castChoices({spell: bolt, row: chosen, sheet: pactSheet, state, ruleset: "2024"});
	assert.deepEqual(choices.map(c => c.id).slice(0, 2), ["pact", "slot:1"]);
	applyCast(state, choices[0], {key: "bolt|tst"});
	assert.equal(state.pactUsed, 1);
	const high = castChoices({spell: {name: "High", level: 2}, row: chosen, sheet: pactSheet, state, ruleset: "2024"});
	assert.equal(high.choices.some(c => c.kind === "pact"), false);
});

test("a granted spell with a use per long rest spends that use, not a slot", () => {
	const resources = [{id: "res:spell:bolt-tst", name: "Bolt", max: 1}];
	const free = usage => ({...granted(usage), freeUses: [{id: "res:spell:bolt-tst", count: 1}]});
	const state = newState();
	const result = castChoices({spell: bolt, row: free([{id: "longRest", count: 1}]), sheet: sheet({resources}), state, ruleset: "2024"});
	assert.deepEqual(ids(result), ["use:res:spell:bolt-tst"]);
	assert.equal(result.slotsFit, false);
	applyCast(state, result.choices[0], {key: "bolt|tst"});
	assert.equal(state.resourcesUsed["res:spell:bolt-tst"], 1);
	// With the use spent, only the dice stay, and the dialog can name what is empty.
	const empty = castChoices({spell: bolt, row: free([{id: "longRest", count: 1}]), sheet: sheet({resources}), state, ruleset: "2024"});
	assert.deepEqual([ids(empty), empty.spent], [["dice"], "Bolt"]);
	// With "always prepared" as well, the slots are possible too.
	const both = castChoices({spell: bolt, row: free([{id: "always"}, {id: "longRest", count: 1}]), sheet: sheet({resources}), state: newState(), ruleset: "2024"});
	assert.deepEqual(ids(both), ["use:res:spell:bolt-tst", "slot:1", "slot:2", "dice"]);
});

test("a cost that Ledger does not know offers the dice only", () => {
	const item = choicesFor(granted([{id: "charges", count: 3}], "item"));
	assert.deepEqual(ids(item), ["dice"]);
	assert.deepEqual(ids(choicesFor(granted([{id: "will"}], "item"))), ["free"]);
	const points = castChoices({spell: bolt, row: granted([{id: "resource", count: 2, resource: "focus"}], "class"), sheet: sheet({resources: [{id: "res:x:focus", name: "Focus Points", max: 3}]}), state: newState(), ruleset: "2024"});
	assert.deepEqual(ids(points), ["use:res:x:focus"]);
	assert.equal(points.choices[0].count, 2);
});

test("rituals: 2024 for every caster, 2014 only with Ritual Casting", () => {
	const spell = {name: "Rite", level: 1, meta: {ritual: true}};
	assert.equal(canRitual(spell, chosen, {ruleset: "2024", block: null}), true);
	assert.equal(canRitual(spell, chosen, {ruleset: "2014", block: {ritual: null}}), false);
	assert.equal(canRitual(spell, chosen, {ruleset: "2014", block: {ritual: "listed"}}), true);
	assert.equal(canRitual(spell, granted([{id: "innate"}]), {ruleset: "2014", block: {ritual: "listed"}}), false);
	assert.equal(canRitual(spell, granted([{id: "ritual"}]), {ruleset: "2014", block: null}), true);
	assert.equal(canRitual(spell, granted([{id: "will"}], "item"), {ruleset: "2024", block: null}), false);
	assert.equal(canRitual(bolt, chosen, {ruleset: "2024", block: null}), false, "no Ritual tag");
	const nested = [{name: "Spellcasting", entries: [{type: "entries", name: "Ritual Casting", entries: ["a ritual if you have the spell in your spellbook"]}]}];
	assert.equal(ritualRule("2014", nested), "book");
	assert.equal(ritualRule("2014", [{name: "Ritual Casting", entries: ["any spell you know"]}]), "listed");
	assert.equal(ritualRule("2014", [{name: "Spellcasting", entries: ["no rituals"]}]), null);
	assert.equal(ritualRule("2024", [{name: "Ritual Adept", entries: []}]), "book");
	assert.equal(ritualRule("2024", []), "listed");
});

test("concentration starts with the cast, and the dice-only choice changes nothing", () => {
	const state = {...newState(), concentration: "old|tst", concentrationChecks: [{id: "x"}]};
	applyCast(state, {kind: "dice", level: 1}, {key: "bolt|tst", concentration: true});
	assert.equal(state.concentration, "old|tst");
	applyCast(state, {kind: "slot", level: 1}, {key: "bolt|tst", concentration: true});
	assert.equal(state.concentration, "bolt|tst");
	assert.deepEqual(state.concentrationChecks, []);
});

test("dice add up by size", () => {
	assert.equal(addDice("8d6", "1d6", 2), "10d6");
	assert.equal(addDice("2d8", "2d8", 2), "6d8");
	assert.equal(addDice("1d8+3", "1d6+1", 2), "1d8+2d6+5");
	assert.equal(addDice("4d4", "1d4", 0), "4d4");
});

const burst = {
	name: "Burst", level: 3, savingThrow: ["dexterity"],
	entries: ["Each creature takes {@damage 8d6} Fire damage."],
	entriesHigherLevel: [{type: "entries", name: "Higher", entries: ["The damage increases by {@scaledamage 8d6|3-9|1d6}."]}],
};

test("a leveled spell scales with the slot", () => {
	const at3 = spellRolls(burst, {slotLevel: 3});
	assert.deepEqual(at3.rolls.map(r => [r.kind, r.expression, r.type]), [["damage", "8d6", "fire"]]);
	assert.equal(at3.higher, false);
	const at5 = spellRolls(burst, {slotLevel: 5});
	assert.equal(at5.rolls[0].expression, "10d6");
	assert.equal(at5.higher, true);
	// A list of levels: only each second slot level adds a die.
	const steps = {...burst, level: 2, entries: ["{@damage 1d8} force damage"], entriesHigherLevel: ["{@scaledamage 1d8|2,4,6,8|1d8}"]};
	assert.equal(spellRolls(steps, {slotLevel: 3}).rolls[0].expression, "1d8");
	assert.equal(spellRolls(steps, {slotLevel: 4}).rolls[0].expression, "2d8");
	assert.equal(spellRolls(steps, {slotLevel: 7}).rolls[0].expression, "3d8");
});

test("healing adds the spellcasting modifier", () => {
	const heal = {name: "Heal", level: 1, entries: ["A creature regains Hit Points equal to {@dice 2d4} plus your spellcasting ability modifier."], entriesHigherLevel: ["{@scaledice 2d4|1-9|2d4}"]};
	assert.deepEqual(spellRolls(heal, {slotLevel: 2, abilityMod: 3}).rolls.map(r => [r.kind, r.expression]), [["heal", "4d4+3"]]);
	assert.equal(spellRolls(heal, {slotLevel: 1, abilityMod: -1}).rolls[0].expression, "2d4-1");
	const unknown = spellRolls(heal, {slotLevel: 1, abilityMod: null}).rolls[0];
	assert.deepEqual([unknown.expression, unknown.missingAbility], ["2d4", true]);
});

test("when only one of two damage types grows, the player chooses which one", () => {
	const spell = higher => ({name: "Twin", level: 1, entries: ["It takes {@damage 1d6} fire damage and {@damage 1d6} cold damage."], entriesHigherLevel: [higher]});
	const rolls = (s, slotLevel) => {
		const out = spellRolls(s, {slotLevel});
		return [out.rolls.map(r => `${r.expression} ${r.type}`), out.either];
	};
	const either = spell("The fire damage or the cold damage (your choice) increases by {@scaledamage 1d6|1-9|1d6} for each level.");
	assert.deepEqual(rolls(either, 1), [["1d6 fire", "1d6 cold"], false]);
	assert.deepEqual(rolls(either, 2), [["2d6 fire", "2d6 cold", "1d6 fire", "1d6 cold"], true]);
	const both = spell("When you use a slot of level 2 or higher, both types of damage increase by {@scaledamage 1d6|1-9|1d6} for each level.");
	assert.deepEqual(rolls(both, 2), [["2d6 fire", "2d6 cold"], false]);
});

test("a cantrip follows the character level, also with two tables", () => {
	const toll = {
		name: "Toll", level: 0,
		entries: ["It takes {@damage 1d8} Necrotic damage, or {@damage 1d12} Necrotic damage when hurt."],
		entriesHigherLevel: ["At 5 ({@damage 2d8} or {@damage 2d12})."],
		scalingLevelDice: [
			{label: "Necrotic damage", scaling: {1: "1d8", 5: "2d8", 11: "3d8"}},
			{label: "Necrotic damage to wounded creature", scaling: {1: "1d12", 5: "2d12", 11: "3d12"}},
		],
	};
	assert.deepEqual(spellRolls(toll, {characterLevel: 4}).rolls.map(r => r.expression), ["1d8", "1d12"]);
	const at11 = spellRolls(toll, {characterLevel: 12});
	assert.deepEqual(at11.rolls.map(r => [r.expression, r.type, r.label]), [["3d8", "necrotic", "Necrotic damage"], ["3d12", "necrotic", "Necrotic damage to wounded creature"]]);
	assert.equal(at11.higher, false);
	assert.deepEqual(castChoices({spell: toll, row: chosen, sheet: sheet(), state: newState(), ruleset: "2024"}).choices.map(c => c.kind), ["free"]);
});

test("a spell with nothing to scale shows its higher-level text", () => {
	const darts = {name: "Darts", level: 1, entries: ["Each dart deals {@damage 1d4 + 1} Force damage."], entriesHigherLevel: ["One more dart for each slot level above 1."]};
	assert.equal(spellRolls(darts, {slotLevel: 1}).higher, false);
	const up = spellRolls(darts, {slotLevel: 3});
	assert.deepEqual([up.rolls[0].expression, up.higher], ["1d4+1", true]);
	// A cantrip without a table (more beams at higher levels) shows its text too.
	assert.equal(spellRolls({name: "Beam", level: 0, entries: ["{@damage 1d10}"], entriesHigherLevel: ["Two beams at level 5."]}, {characterLevel: 5}).higher, true);
	// Text that the roller cannot read gives no button.
	assert.deepEqual(spellRolls({name: "Odd", level: 1, entries: ["{@dice 1d4 × 10} and {@damage 5}"]}).rolls, []);
});
