// The attack bonus, the damage and the save DC of companions, from the words in their stat blocks.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {newCharacter} from "../../shared/character.js";
import {monsterAttacks} from "../../shared/engine/companions.js";
import {valuesInText} from "../../shared/engine/companion-texts.js";
import {companionChoices, companionOwner, companionStat} from "../../shared/engine/companion-values.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {buildMonsterStat} from "../../shared/monster-stat.js";

let res;
let idx;
before(async () => {
	({res, idx} = await fixtureIndex());
});

const OWNER = {
	pb: 3, mod: {str: 0, dex: 1, con: 2, int: 4, wis: 3, cha: -1}, level: 6, classes: [{name: "artificer", level: 6}],
	casters: [{name: "artificer", casting: 4, saveDc: 15, spellAttack: 7}], casting: 4, saveDc: 15, spellAttack: 7,
};
const creature = (entries, more = {}) => buildMonsterStat({name: "Mock", source: "HB", str: 16, hp: {special: "5"}, action: [{name: "Hit", entries}], ...more}, "mock|hb");
const attackOf = (text, picked, more, owner = OWNER) => monsterAttacks(companionStat(creature([text], more), owner, picked))[0];
const toHitOf = words => attackOf(`{@atkr m} ${words}, reach 5 ft. {@h}{@damage 1d6} Fire damage.`)?.toHit;
const damageOf = (words, picked) => attackOf(`{@atk mw} {@hit 5} to hit, reach 5 ft., one target. {@h}${words} damage.`, picked, {summonedBySpellLevel: 3})?.damage;
const textOf = (text, given = {}) => valuesInText(text, {stat: creature([]), owner: OWNER, spellLevel: null, kind: null, ...given});

test("attack bonus: in the words of both rules versions and of homebrew", () => {
	for (const [words, value] of [
		["{@hitYourSpellAttack}", 7],
		["{@hitYourSpellAttack} to hit", 7],
		["{@hitYourSpellAttack Bonus equals your spell attack modifier}", 7],
		["{@hitYourSpellAttack your Spell Attack Modifier + 1}", 8],
		["Bonus equals your spell attack modifier", 7],
		["your Artificer spell attack modifier to hit", 7],
		["+(your spell attack bonus)", 7],
		["{@hit 3 plus PB} to hit", 6],
		["{@hit +4+PB|+4 plus PB} to hit", 7],
		["{@hit 4+2$prompt_number:min=2,title=Enter your Proficiency Bonus,default=2$|+4+PB} to hit", 7],
		["+ 4 + your Proficiency Bonus to hit", 7],
		["Bonus equals your Intelligence modifier plus your {@variantrule Proficiency|XPHB|Proficiency Bonus}", 7],
		["your proficiency bonus + its Strength modifier to hit", 6],
		["{@hit 5} (+ your Wisdom modifier) to hit", 8],
		["{@hit 5} (Dex + PB) to hit", 5],
		["{@hit 6} to hit", 6],
		["{@hitYourSpellAttack your Spell Attack Modifier + 2 to hit}", 9],
		["+6 + your PB to hit", 9],
	]) assert.equal(toHitOf(words), value, words);
});

test("a monster with a challenge rating and fixed values uses its own proficiency bonus", () => {
	const text = "{@atk mw} {@hit 8 + PB} to hit, reach 5 ft. {@h}{@damage 1d8 + PB} fire damage.";
	const whole = {cr: "17", ac: [19], hp: {average: 200, formula: "16d12 + 96"}};
	const facts = more => (a => [a.toHit, a.damage[0].expr])(attackOf(text, {}, more));
	assert.deepEqual(facts(whole), [14, "1d8+6"]);
	assert.deepEqual(facts({...whole, summonedByClass: "Artificer|HB"}), [11, "1d8+3"]);
	assert.deepEqual(facts({cr: "17"}), [11, "1d8+3"], "its hit points come from the owner");
	assert.equal(attackOf(text.replace("PB", "your proficiency bonus"), {}, whole).toHit, 11);
});

test("homebrew leaves out the word \"reach\"", () => {
	const {toHit, damage} = attackOf("{@atk mw} {@hit 5+PB}, 5 ft., one target. {@h}{@damage 1d6} fire damage.");
	assert.deepEqual([toHit, damage[0].expr], [8, "1d6"]);
});

test("an attack bonus that is not clear gives no attack, and the action stays a text", () => {
	for (const words of [
		"your PB + your Strength or Pact Ability modifier to hit", "{@hit 5} plus your Wood Release attack bonus", "{@hit PB x 2} to hit",
		"PB {@hit 3} to hit", "your Druid spell attack modifier to hit", "{@hit 5} + half your Kindred level to hit", "your attack modifier to hit",
	]) assert.equal(toHitOf(words), undefined, words);
	assert.equal(attackOf("{@atk mw} {@hitYourSpellAttack} to hit, reach 5 ft. {@h}{@damage 1d6} fire damage.", {}, {}, {...OWNER, spellAttack: null}), undefined, "two abilities");
});

test("damage: the proficiency bonus, a modifier and the level of the spell are part of the roll", () => {
	const fire = expr => [{expr, type: "fire"}];
	for (const [words, value] of [
		["{@damage 1d8 plus PB} fire", "1d8+3"],
		["{@damage 1d6+1+PB|1d6+1+PB} fire", "1d6+4"],
		["{@damage 1d8 + 3 + summonSpellLevel} fire", "1d8+7"],
		["7 ({@damage 1d8 + 3 + 3$prompt_number:min=3,title=Input the spell's level!,default=3$|1d8 + 3 + the spell's level}) fire", "1d8+7"],
		["{@damage 1d6} + your Wisdom modifier fire", "1d6+3"],
		["({@damage 1d6} + your Intelligence modifier) fire", "1d6+4"],
		["4 ({@damage 1d8} + your spell attack modifier ) fire", "1d8+7"],
		["4 ({@damage 1d8 + 1}) + PB fire", "1d8+4"],
		["{@damage 1d6} + 2 + the spell's level fire", "1d6+6"],
		["{@dice 1d6} + the spell's level + 2 fire", "1d6+6"],
		["{@damage 2d4} plus your Charisma modifier fire", "2d4-1"],
		["{@damage 2d4 + 1} fire", "2d4+1"],
	]) assert.deepEqual(damageOf(words, {spellLevel: 4}), fire(value), words);
	assert.match(attackOf("{@atk mw} {@hit 5} to hit, reach 5 ft. {@h}4 ({@damage 1d8 + PB}) fire damage.").text, /7 \(1d8 \+ 3\) fire/, "the average fits the roll");
});

test("damage with a part that is not clear gives no attack instead of a number that is too low", () => {
	for (const words of [
		"{@damage 1d6} + your chosen modifier fire", "{@damage 1d6} + 2 + your Ink Bonus fire", "{@damage 1d6 + 2} plus your Rage Damage",
		"{@damage 1d6} + your PB + your Ink Bonus fire", "{@damage 1d6} plus your Strength or Dexterity modifier fire", "{@damage 1d6 + CHA + PB} fire",
	]) assert.equal(damageOf(words), undefined, words);
	const larger = "{@atkr m} {@hitYourSpellAttack}, reach 5 ft. {@h}{@damage 1d8} + your Wisdom modifier Fire damage. This damage increases by {@damage 1d8} when you reach level 5.";
	assert.equal(attackOf(larger), undefined, "the dice depend on the level");
});

test("extra damage under a condition and a choice of damage types do not count for each hit", () => {
	const {damage} = attackOf("{@atkr m} {@hit 5}, reach 5 ft. {@h}{@damage 1d8 + PB} Cold or Fire damage plus {@damage 1d4} Acid damage. If the target is prone, it takes an extra {@damage 1d6} Fire damage.");
	assert.deepEqual(damage, [{expr: "1d8+3", type: null}, {expr: "1d4", type: "acid"}, {expr: "1d6", type: "fire", extra: true, when: "If the target is prone"}]);
});

test("save DC: the number stands in the sentence", () => {
	for (const [text, value] of [
		["{@actSave dex} DC equals your spell save DC, each creature", "{@actSave dex} {@dc 15}, each creature"],
		["on a throw against your spell save DC.", "on a throw against {@dc 15}."],
		["The DC equals your spell save DC.", "The DC equals 15."],
		["(DC equal to your spell save)", "(DC equal to 15)"],
		["a DC equal to your spellsave DC, taking", "a DC equal to 15, taking"],
		["(escape DC equal to your spellcasting save DC)", "(escape DC equal to 15)"],
		["on a throw against your spell save DC -5, or fall", "on a throw against {@dc 10}, or fall"],
		["with a DC of 8 + your proficiency bonus + your Wisdom modifier or fall", "with a DC of 14 or fall"],
		["(escape DC is your spell save DC)", "(escape DC is 15)"],
		["against {@dcYourSpellSave}", "against {@dc 15}"],
		["The escape DC is {@dc 10 + PB} here", "The escape DC is {@dc 13} here"],
		["DC equals 8 plus your Wisdom modifier plus your proficiency bonus.", "{@dc 14}."],
		["Use your Artificer spell save DC", "Use {@dc 15}"],
	]) assert.equal(textOf(text), value, text);
	for (const text of [
		"against your Druid spell save DC", "DC equals your Cohort save DC, one creature", "{@dc 12} Strength", "DC equals your Wisdom modifier plus the number of runes",
		"The DC equals 10 plus the spell's level.", "a DC equal to 15 + your level of exhaustion", "a DC equal to 15 + its character level of exhaustion",
	]) assert.equal(textOf(text, {spellLevel: 4}), text, text);
	assert.equal(textOf("against your spell save DC", {owner: {...OWNER, saveDc: null}}), "against your spell save DC");
});

test("the level of the spell: half of it for Multiattack, and a choice only for a creature of a spell", () => {
	assert.equal(textOf("attacks equal to half this spell's level (round down).", {spellLevel: 5}), "attacks equal to 2 (half this spell's level, round down).");
	assert.deepEqual(companionChoices(creature(["{@h}{@damage 1d6 + summonSpellLevel} fire damage."], {summonedBySpellLevel: 7})).spellLevels, [7, 8, 9]);
	assert.deepEqual(companionChoices(creature(["It ends the spell with a check: {@dc 10} + the spell's level."])).spellLevels, []);
});

test("the attacks follow the character, with the 2014 and the 2024 rules", () => {
	const attack = (name, ruleset, cls, ability, level, picked) => {
		const char = {...newCharacter({ruleset}), levels: Array.from({length: level}, () => ({class: cls, hp: null}))};
		char.abilities = {...char.abilities, base: {...char.abilities?.base, [ability]: 16}};
		const {sheet} = evaluate(char, idx);
		const [a] = monsterAttacks(companionStat(res.monsterStats.find(m => m.name === name), companionOwner(sheet), picked));
		return {sheet, toHit: a.toHit, damage: a.damage.map(d => d.expr)};
	};
	for (const level of [2, 5]) {
		const guard = attack("Mock Grove Guard", "2014", "druid|ts1", "wis", level);
		assert.deepEqual([guard.toHit, guard.damage], [2 + guard.sheet.pb, [`1d6+${1 + guard.sheet.pb}`]]);
		for (const ruleset of ["2014", "2024"]) {
			const golem = attack("Mock Book Golem", ruleset, "wizard|tst", "int", level);
			assert.deepEqual([golem.toHit, golem.damage], [golem.sheet.pb + golem.sheet.mod.int, [`1d4+${golem.sheet.mod.int}`]]);
		}
	}
	assert.deepEqual(attack("Mock Ink Spirit", "2024", "wizard|tst", "int", 5, {spellLevel: 4}).damage, ["1d8+6", "1d6"]);
});

test("hostile texts stay bounded and never throw", () => {
	for (const text of ["{@atk mw} ".repeat(3000), `{@damage ${"1d6 + ".repeat(3000)}`, "DC equals ".repeat(3000), `{@h}${"{@damage 1d6} + ".repeat(2000)}`, "(".repeat(20000)]) {
		const start = Date.now();
		textOf(text);
		monsterAttacks({actions: [{name: "x", entries: [text]}]});
		assert.ok(Date.now() - start < 1000, text.slice(0, 20));
	}
	const odd = JSON.parse("{\"type\":\"list\",\"__proto__\":{\"a\":1},\"constructor\":[\"your spell save DC\"],\"items\":[null,3,\"your spell save DC\"]}");
	assert.doesNotThrow(() => companionStat(creature([odd]), OWNER));
});
