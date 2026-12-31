// More dice for a critical hit, and a death save that counts as a 20. The texts have the form of the books with other names.
import assert from "node:assert/strict";
import {test} from "node:test";
import {extraDice} from "../../shared/engine/critical-rolls.js";
import {criticalRuleOf} from "../../shared/engine/text-criticals.js";
import {adjustRoll} from "../../shared/engine/roll-mods.js";
import {applyDeathSave} from "../../shared/engine/damage.js";
import {rollDice} from "../../shared/dice.js";
import {newCharacter, newState, validateCharacter} from "../../shared/character.js";
import {isNewField, withoutNewFields} from "../../shared/character-fields.js";
import {effectivePolicy} from "../../client/src/lib/source-policy.js";
import {runKeeper} from "../helpers/keeper.mjs";

const both = (name, check) => {
	for (const ruleset of ["2014", "2024"]) test(`${name} (${ruleset})`, () => check(ruleset));
};
const AXE = {name: "Long Axe", type: "M", weapon: true, weaponCategory: "martial", property: ["2H"], dmg1: "1d12", dmgType: "S"};
const BOW = {name: "Long Bow", type: "R", weapon: true, weaponCategory: "martial", property: ["2H"], dmg1: "1d8", dmgType: "P", range: "150/600"};
const brutal = (n, words) => ({name: `Hard Hit (${n})`, level: 1, entries: [`Beginning at 9th level, you can roll ${words} additional weapon damage di${n === 1 ? "e" : "ce"} when determining the extra damage for a critical hit with a melee attack.`]});
const SAVAGE = "When you score a critical hit with a melee weapon attack, you can roll one of the weapon's damage dice one additional time and add it to the extra damage of the critical hit.";
const PIERCE = "When you score a critical hit that deals piercing damage to a creature, you can roll one additional damage die when determining the extra piercing damage the target takes.";
const diceOf = (ruleset, features) => {
	const {attacks} = runKeeper({ruleset, features, items: [AXE, BOW]}).sheet;
	return Object.fromEntries(attacks.map(a => [a.name, a.criticalDice]));
};

test("a sentence with another form gives no dice", () => {
	const diceIn = sentence => criticalRuleOf(sentence)?.criticalDice ?? null;
	assert.deepEqual(diceIn(SAVAGE), {count: 1, attack: "a melee weapon attack", type: null});
	assert.deepEqual(diceIn(PIERCE), {count: 1, attack: "", type: "piercing"});
	assert.equal(diceIn("When you score a critical hit with a melee attack against an undead, you can roll one additional damage die."), null);
	assert.equal(diceIn("Once per turn, you can roll one additional weapon damage die."), null);
	assert.equal(diceIn(`When ${"you ".repeat(5000)}`), null);
});

both("the higher level of a feature counts, only for melee weapons and with its name", ruleset => {
	const dice = diceOf(ruleset, [brutal(1, "one"), brutal(2, "two")]);
	assert.deepEqual(dice["Long Axe"], [{name: "Hard Hit", count: 2}]);
	assert.equal(dice["Long Bow"], undefined);
	assert.equal(dice["Unarmed Strike"], undefined);
});

both("two features add up", ruleset => {
	assert.deepEqual(diceOf(ruleset, [brutal(1, "one"), {name: "Wild Blows", entries: [SAVAGE]}])["Long Axe"], [{name: "Hard Hit", count: 1}, {name: "Wild Blows", count: 1}]);
});

both("a die for one damage type", ruleset => {
	const dice = diceOf(ruleset, [{name: "Needle", entries: [PIERCE]}]);
	assert.deepEqual([dice["Long Axe"], dice["Long Bow"]], [undefined, [{name: "Needle", count: 1}]]);
});

test("the roll has the dice of the weapon twice and the additional dice once", () => {
	const more = extraDice([{name: "A", count: 2}, {name: "B", count: 1}], "1d12+4");
	assert.equal(more, "+3d12");
	assert.equal(adjustRoll({expression: "1d12+4", tags: ["damage"], critical: true, more}, []).expression, "2d12+4+3d12");
	assert.equal(adjustRoll({expression: "1d12+4", tags: ["damage"], more}, []).expression, "1d12+4");
	assert.equal(extraDice(undefined, "1d12"), "");
});

test("the rule of the table changes the dice of a critical hit, and additional dice roll once", () => {
	const roll = (criticalRule, expression = "1d8+4", more = "") => adjustRoll({expression, tags: ["damage"], critical: true, criticalRule, more}, []).expression;
	assert.deepEqual([null, "perkins", "double", "other"].map(rule => roll(rule)), ["2d8+4", "8+1d8+4", "(1d8+4)*2", "2d8+4"]);
	assert.deepEqual(["perkins", "double"].map(rule => roll(rule, "1d12+4", "+1d12")), ["12+1d12+4+1d12", "(1d12+4)*2+1d12"]);
	assert.deepEqual(["perkins", "double"].map(rule => roll(rule, "3")), ["3", "(3)*2"], "a damage without dice");
	assert.equal(roll("perkins", "2d6kh1-1d4"), "2+2d6kh1-1d4");
	const mods = Array.from({length: 20}, (_, i) => ({name: `E${i}`, source: "effect", targets: ["damage"], dice: "1d4"}));
	for (const criticalRule of [null, "perkins", "double"]) {
		const long = adjustRoll({expression: "10d10+10d10", tags: ["damage"], critical: true, criticalRule, more: "+12d12"}, mods).expression;
		assert.ok(rollDice(long).total > 0, "the longest one is still a valid roll");
	}
});

both("the party or the character names the rule on the sheet", ruleset => {
	const ruleOf = variants => runKeeper({ruleset, opts: {sourcePolicy: {mode: "all", list: [], ...(variants ? {variants} : {})}}}).sheet.criticalRule;
	assert.deepEqual([ruleOf(null), ruleOf({critical: "perkins"})], [null, "perkins"]);
	const own = {criticalRule: "double"};
	assert.deepEqual(effectivePolicy(own, null).variants, {critical: "double"});
	assert.equal(effectivePolicy(own, {}).variants, undefined, "a party with the standard rules has them for all");
	assert.deepEqual(effectivePolicy(own, {variants: {critical: "perkins"}}).variants, {critical: "perkins"});
	assert.equal(effectivePolicy({}, null).variants, undefined);
});

test("the own rule of a character is a known one, and the table of an older version does not get it", () => {
	const ruleOf = criticalRule => validateCharacter({...newCharacter({name: "A"}), criticalRule}).criticalRule;
	assert.deepEqual(["perkins", "double", "other", 7, null].map(ruleOf), ["perkins", "double", undefined, undefined, undefined]);
	assert.equal(isNewField("criticalRule"), true);
	assert.equal("criticalRule" in withoutNewFields({name: "A", criticalRule: "double"}), false);
	assert.deepEqual(withoutNewFields({name: "A", state: {turns: 1, hp: 2}}), {name: "A", state: {hp: 2}});
});

const SURVIVE = {name: "Not Today", entries: ["You have advantage on Death Saving Throws. Moreover, when you roll 18–20 on a Death Saving Throw, you gain the benefit of rolling a 20 on it."]};

both("a death save has the bonuses for all saving throws, and the names of what gives them", ruleset => {
	const {deathSave} = runKeeper({ruleset, items: [{name: "Lucky Ring", bonusSavingThrow: "+1"}]}).sheet;
	assert.deepEqual([deathSave.total, deathSave.parts, deathSave.critical], [1, [{name: "Lucky Ring", value: 1}], {from: 20, name: null}]);
});

test("exhaustion lowers a death save only in the 2024 rules", () => {
	const save = ruleset => runKeeper({ruleset, char: {state: {exhaustion: 2}}}).sheet.deathSave;
	assert.deepEqual([save("2024").total, save("2024").parts], [-4, [{name: "Exhaustion 2", value: -4}]]);
	assert.equal(save("2014").total, 0);
});

both("what needs a conscious character does not count for a death save", ruleset => {
	const aura = conscious => ({name: "Glow", entries: [`You gain a +2 bonus to saving throws.${conscious ? " You must be conscious to grant this bonus." : ""}`]});
	const saves = [false, true].map(one => runKeeper({ruleset, features: [aura(one)]}).sheet);
	assert.deepEqual(saves.map(sheet => sheet.deathSave.total), [2, 0]);
	assert.equal(saves[0].saves.con.total, saves[1].saves.con.total);
});

both("a feature lets a lower number count as a 20", ruleset => {
	const {deathSave} = runKeeper({ruleset, features: [SURVIVE]}).sheet;
	assert.deepEqual(deathSave.critical, {from: 18, name: "Not Today"});
	const roll = (natural, critical) => {
		const state = {hp: {current: 0}, deathSaves: {success: 1, fail: 2}};
		return [applyDeathSave(state, {natural, total: natural, critical}), state.hp.current];
	};
	assert.deepEqual([roll(18, 18), roll(17, 18), roll(18, 20), roll(18, undefined)], [["up", 1], ["success", 0], ["success", 0], ["success", 0]]);
});

both("a die that a feature gives only in its state counts only while the state is on", ruleset => {
	const list = (...items) => ({type: "list", items});
	const fury = {name: "Fury", entries: ["As a bonus action, you enter a fury for 1 minute. While your fury is active, you gain the following benefits:", list("You have advantage on Strength checks.", SAVAGE)]};
	const always = {name: "Wild Blows", entries: [SAVAGE]};
	const dice = (state = {}) => runKeeper({ruleset, features: [fury, always], items: [AXE], char: {state: {...newState(), ...state}}}).sheet.attacks.find(one => one.name === "Long Axe").criticalDice;
	assert.deepEqual(dice(), [{name: "Wild Blows", count: 1}]);
	assert.deepEqual(dice({modes: {"state-fury": "on"}}).map(({name}) => name).sort(), ["Fury", "Wild Blows"]);
});
