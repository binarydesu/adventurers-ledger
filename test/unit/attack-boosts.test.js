// What the player switches on for some attacks only: a lower attack roll for more damage, and one better weapon. All texts are
// made up.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper as run} from "../helpers/keeper.mjs";
import {newState} from "../../shared/character.js";

const RULESETS = ["2014", "2024"];
const SCORES = {method: "manual", base: {str: 16, dex: 14, con: 10, int: 10, wis: 10, cha: 14}};
const weapon = (name, type, property, dmg1 = "1d10") => ({name, type, property, dmg1, dmgType: "S", weapon: true, weaponCategory: "simple", ...(type === "R" ? {range: "80/320"} : {})});
const ITEMS = [weapon("Big Axe", "M", ["H", "2H"]), weapon("Small Knife", "M", ["L", "F"], "1d4"), weapon("Bow", "R", ["2H"], "1d8")];
const sheetOf = (text, modes, more = {}) => run({
	features: [{name: "Trick", entries: [text].flat()}], items: ITEMS, cls: {startingProficiencies: {weapons: ["simple"]}}, level: 5,
	...more, char: {abilities: SCORES, state: {...newState(), modes}},
}).sheet;
/** {name: [attack roll, damage]} of the attacks whose numbers the state changes. */
function changed (text, value = "on", more = {}) {
	const [off, on] = [{}, {"state-trick": value}].map(modes => sheetOf(text, modes, more).attacks);
	const pairs = on.map((attack, i) => [attack, off[i]]).filter(([now, before]) => now.toHit !== before.toHit || now.damage !== before.damage);
	return Object.fromEntries(pairs.map(([now, before]) => [now.name, [now.toHit - before.toHit, now.damage]]));
}

const trade = (attack, penalty = "-5 penalty to the attack roll", damage = "you add +10 to the attack's damage") => (
	`Before you make ${attack}, you can choose to take a ${penalty}. If the attack hits, ${damage}.`);

test("a lower attack roll for more damage counts for the attacks that the text names, in both rules", () => {
	for (const ruleset of RULESETS) {
		const of = text => changed(text, "on", {ruleset});
		assert.deepEqual(of(trade("a melee attack with a heavy weapon that you are proficient with")), {"Big Axe": [-5, "1d10+13"]}, ruleset);
		assert.deepEqual(of(trade("an attack with a ranged weapon that you are proficient with")), {Bow: [-5, "1d8+12"]}, ruleset);
		assert.deepEqual(of(trade("a weapon attack with a light or finesse weapon")), {"Small Knife": [-5, "1d4+13"]}, ruleset);
		assert.deepEqual(of(trade("an unarmed strike")), {"Unarmed Strike": [-5, "14"]}, ruleset);
		assert.deepEqual(of(trade("a melee attack with a small knife")), {"Small Knife": [-5, "1d4+13"]}, ruleset);
	}
});

test("the numbers can come from the proficiency bonus", () => {
	const words = "penalty to the attack roll equal to your proficiency bonus";
	assert.deepEqual(changed(trade("an unarmed strike", words, "you add twice your proficiency bonus to the attack's damage")), {"Unarmed Strike": [-3, "10"]});
	assert.deepEqual(changed(trade("an unarmed strike", words, "you add a bonus to the attack's damage equal to double your proficiency bonus")), {"Unarmed Strike": [-3, "10"]});
});

test("a weapon without proficiency does not get what needs it", () => {
	const text = trade("a melee attack with a heavy weapon that you are proficient with");
	assert.deepEqual(changed(text, "on", {cls: {startingProficiencies: {}}}), {});
});

test("the row names what changed its numbers, and the switch says what it does", () => {
	const {attacks, states} = sheetOf(trade("a melee attack with a heavy weapon"), {"state-trick": "on"});
	const [axe] = attacks;
	assert.deepEqual([axe.toHitParts.at(-1), axe.damageParts.at(-1)], [{name: "Trick", value: -5}, {name: "Trick", value: 10}]);
	assert.deepEqual(states[0].gives, [{kind: "attackBoost", attack: -5, damage: 10, words: "melee attack with a heavy weapon"}]);
});

test("another text gives no switch", () => {
	const no = text => assert.equal(sheetOf(text, {}).states, undefined, text);
	no("When you hit a creature with a heavy weapon, the weapon deals extra damage equal to your proficiency bonus.");
	no("Before you make a melee attack with a heavy weapon, you can choose to take a -5 penalty to the attack roll. If the attack hits, the target falls prone.");
	no("When you cast Beam, you can choose to take a -5 penalty to the attack roll. If the attack hits, you add +10 to the attack's damage.");
});

const IMBUE = kind => `As an action, you can imbue one ${kind}weapon that you are holding with light. For 1 minute, you add your Charisma modifier to attack rolls made with that weapon (with a minimum bonus of +1).`;

test("the player picks the weapon that a feature makes better, in both rules", () => {
	for (const ruleset of RULESETS) {
		const options = kind => sheetOf(IMBUE(kind), {}, {ruleset}).states[0].options.map(o => o.label);
		assert.deepEqual([options(""), options("Melee ")], [["Big Axe", "Small Knife", "Bow"], ["Big Axe", "Small Knife"]]);
		assert.deepEqual(changed(IMBUE(""), "i2", {ruleset}), {Bow: [2, "1d8+2"]}, ruleset);
	}
});
