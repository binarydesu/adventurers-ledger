// The armor class and the hit points of companions, from the formulas of their stat blocks.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {newCharacter, validateCharacter, ValidationError} from "../../shared/character.js";
import {companionHp} from "../../shared/engine/companions.js";
import {companionChoices, companionOwner, companionStat, companionValues, readCompanionFormula} from "../../shared/engine/companion-values.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {FORMULA_LENGTH, buildMonsterStat} from "../../shared/monster-stat.js";
import {npcFromStat, npcStat} from "../../shared/npc/npc.js";

let res;
let idx;
before(async () => {
	({res, idx} = await fixtureIndex());
});

const OWNER = {pb: 3, mod: {str: 0, dex: 1, con: 2, int: 4, wis: 3, cha: -1}, level: 9, classes: [{name: "artificer", level: 6}, {name: "blood hunter", level: 3}], casting: 4, saveDc: 15, casters: []};
const creature = (hp, ac = [12], more = {}) => buildMonsterStat({name: "Mock", source: "HB", con: 16, hp: {special: hp}, ac, ...more}, "mock|hb");
const hpOf = (text, picked, more) => companionValues(creature(text, [12], more), OWNER, picked).hp;
const acOf = (text, picked) => companionValues(creature("1", [{special: text}]), OWNER, picked).ac;

test("hit points: a number and a multiple of a level, in the words of both rules versions and of homebrew", () => {
	for (const [text, value] of [
		["5 + five times your artificer level (the thing has a number of Hit Dice [d8s] equal to your artificer level)", 35],
		["5 plus five times your Artificer level (the thing has a number of Hit Dice [d8s] equal to your Artificer level)", 35],
		["2 + your Intelligence modifier + five times your artificer level", 36],
		["equal the thing's Constitution modifier + your Wisdom modifier + five times your artificer level", 36],
		["equal to five times your level in this class + your Intelligence modifier", 34],
		["twice your artificer level", 12],
		["10 + ten times your level", 100],
		["10 + ten times its creator's Character Level", 100],
		["4 + four times your blood hunter level.", 16],
		["5 + (6 x your artificer level)", 41],
		["(3*Artificer level)", 18],
		["15 + fifteen times your level", 150],
		["30 + 10 × PB", 60],
		["7 + seven times caregiver's level (number of d8 Hit Dice equal to their caregiver's level)", 70],
		["5 + 5 times your level in this class", 35],
	]) assert.equal(hpOf(text, {}, {summonedByClass: "Artificer|HB"}), value, text);
});

test("armor class: proficiency bonus, ability modifier and save DC of the owner", () => {
	for (const [text, value] of [
		["13 + PB (natural armor)", 16],
		["13 +PB (Natural Armour)", 16],
		["14 + your Proficiency Bonus", 17],
		["10 plus your Intelligence modifier", 14],
		["12 + your Charisma modifier", 11],
		["11 + its Constitution modifier + your proficiency bonus", 17],
		["13 + half of your proficiency bonus", 14],
		["equal to your spell save DC (natural armor)", 15],
	]) assert.equal(acOf(text), value, text);
});

test("a spell: the level counts, and without a choice it is the lowest level of the spell", () => {
	const spirit = creature("40 + 15 for each spell level above 4th", [{special: "13 + the level of the spell (natural armor)"}], {summonedBySpellLevel: 4});
	assert.deepEqual(companionChoices(spirit), {spellLevels: [4, 5, 6, 7, 8, 9], kinds: []});
	assert.deepEqual(companionValues(spirit, OWNER), {ac: 17, hp: 40});
	assert.deepEqual(companionValues(spirit, OWNER, {spellLevel: 6}), {ac: 19, hp: 70});
	assert.equal(hpOf("5 + 10 per spell level (it has a number of Hit Dice [d10s] equal to the spell's level)", {spellLevel: 3}), 35);
	assert.equal(hpOf("70 + 10 for each spell slot level above 7", {spellLevel: 8}), 80);
	assert.equal(hpOf("equal the beast's Constitution modifier + your spellcasting ability modifier + ten times the spell's level", {spellLevel: 2}), 27);
	assert.deepEqual(companionChoices(creature("30 + 10 for each spell level above 3")).spellLevels[0], 3, "the text names the lowest level");
});

test("variants: one of two numbers needs a choice, an extra for one variant does not", () => {
	const spirit = creature("30 (Ghostly and Putrid only) or 20 (Skeletal only) + 10 for each spell level above 3", [{special: "11 + the spell's level + 2 (Putrid only)"}]);
	assert.deepEqual(companionChoices(spirit).kinds, ["putrid", "ghostly", "skeletal"]);
	assert.deepEqual(companionValues(spirit, OWNER), {ac: 14, hp: null});
	assert.deepEqual(companionValues(spirit, OWNER, {kind: "putrid", spellLevel: 4}), {ac: 17, hp: 40});
	assert.deepEqual(companionValues(spirit, OWNER, {kind: "skeletal"}), {ac: 14, hp: 20});
	assert.equal(hpOf("10 (Medium or smaller), 20 (Large), 40 (Huge)", {kind: "large"}), 20);
	assert.equal(hpOf("10 (Medium or smaller), 20 (Large), 40 (Huge)", {kind: "gone"}), null);
});

test("a text that is not completely clear gives no value", () => {
	for (const text of [
		"127 (17d8 + 51) reduced to 107; subtract 1 for each day that passes", "209 (Damage Threshold 10)", "Your own HP", "varies", "—(immune to damage)",
		"10 + five times your level, or the object's original Hit Points if higher", "1d10 (or 6) + its Constitution modifier per soul binder level",
		"95 (7d12 + 49) plus 95 (7d12 + 49) per player character", "10 plus 5 HP per Sorcery Point spent", "Half the HP maximum of its summoner",
		"5 + five times your", "(5 + 3", "5 +", "", "12 + Strength modifier", "20 + (5 x your artificer level", "13 + INT",
	]) assert.equal(readCompanionFormula(text), null, text);
	assert.equal(hpOf("5 + five times your warlock level"), null, "the character does not have the class");
	assert.equal(hpOf("5 + five times your constructor level"), null);
	assert.equal(hpOf("5 + five times your level in this class"), null, "the data does not name the class");
	assert.equal(readCompanionFormula(`5 + five times your level${" ".repeat(FORMULA_LENGTH)}`), null, "the end of a cut text is not known");
	assert.equal(readCompanionFormula(null), null);
	assert.equal(readCompanionFormula("(".repeat(300)), null);
	assert.equal(hpOf("5 - 90"), 0, "never below 0");
});

test("with two spellcasting abilities, the app does not guess which one counts", () => {
	const sheet = classes => ({pb: 2, mod: {int: 3, wis: 1}, totalLevel: 2, classes: [], spellcasting: {classes}});
	assert.deepEqual([companionOwner(sheet([{ability: "int", dc: 13}, {ability: "int", dc: 13}]))].map(o => [o.casting, o.saveDc]), [[3, 13]]);
	assert.equal(companionOwner(sheet([{ability: "int", dc: 13}, {ability: "wis", dc: 11}])).casting, null);
	assert.equal(companionOwner(sheet([])).saveDc, null);
	const both = companionOwner(sheet([{name: "Wizard", ability: "int", dc: 13}, {name: "Druid", ability: "wis", dc: 11}]));
	const dcFor = more => companionValues(creature("1", [{special: "your spell save DC"}], more), both).ac;
	assert.deepEqual([dcFor({}), dcFor({summonedByClass: "Druid|HB"}), dcFor({summonedByClass: "Wizard|HB"})], [null, 11, 13], "a creature of a class uses that class");
});

test("the values follow the level of the character, with the 2014 and the 2024 rules", () => {
	const stat = name => res.monsterStats.find(m => m.name === name);
	const at = (ruleset, cls, level, ability) => {
		const char = {...newCharacter({ruleset}), levels: Array.from({length: level}, () => ({class: cls, hp: null}))};
		char.abilities = {...char.abilities, base: {...char.abilities?.base, [ability]: 16}};
		return companionOwner(evaluate(char, idx).sheet);
	};
	const guard = level => companionValues(stat("Mock Grove Guard"), at("2014", "druid|ts1", level, "wis"));
	assert.deepEqual([guard(2), guard(5)], [{ac: 14, hp: 10}, {ac: 15, hp: 19}]);
	const wizard = at("2024", "wizard|tst", 3, "int");
	const golem = companionValues(stat("Mock Book Golem"), wizard);
	assert.deepEqual(golem, {ac: 11 + wizard.mod.int, hp: 18});
	assert.equal(companionValues(stat("Mock Grove Guard"), wizard).hp, null, "a wizard has no druid level");
});

test("the stat block shows the value with its formula, and the text is not cut", () => {
	const long = "5 plus five times your Artificer level (the companion has a number of Hit Dice [d8s] equal to your Artificer level)";
	const stat = creature(long, [{special: "10 plus your Intelligence modifier"}]);
	assert.equal(stat.hpSpecial, long);
	const shown = companionStat(stat, OWNER);
	assert.deepEqual([shown.ac, shown.acText, shown.hp, shown.hpSpecial], [14, "14 (10 plus your Intelligence modifier)", 35, `(${long})`]);
	const plain = buildMonsterStat({name: "A", source: "HB", ac: [13], hp: {average: 7, formula: "2d6"}}, "a|hb");
	assert.deepEqual(companionStat(plain, OWNER), plain, "fixed values stay");
	assert.equal(npcStat(npcFromStat(stat, {ruleset: "2024"})).hpSpecial, long, "a copy as an NPC keeps the whole text");
});

test("a number that the data has as text is a number", () => {
	const stat = creature("105", [{special: "15"}]);
	assert.deepEqual([stat.hp, stat.hpSpecial, stat.ac, stat.acText], [105, null, 15, "15"]);
});

test("the document: no own maximum, the level of the spell and the variant", () => {
	const make = over => validateCharacter({...newCharacter({name: "A"}), companions: [{id: "a", monster: "m|x", name: "n", role: "other", hpMax: null, notes: null, ...over}]}).companions[0];
	assert.deepEqual(make(), {id: "a", monster: "m|x", name: "n", role: "other", hpMax: null, notes: null});
	assert.deepEqual([make({spellLevel: 4, kind: "air"})].map(c => [c.spellLevel, c.kind]), [[4, "air"]]);
	assert.throws(() => make({spellLevel: 10}), ValidationError);
	assert.throws(() => make({kind: "x".repeat(200)}), ValidationError);
	assert.throws(() => make({kind: 5}), ValidationError);
});

test("hit points never show more than a maximum that fell", () => {
	const state = {companionHp: {a: {current: 30, temp: 2}}};
	assert.deepEqual(companionHp(state, {id: "a", hpMax: 25}), {current: 25, temp: 2, max: 25});
	assert.deepEqual(companionHp(state, {id: "a", hpMax: null}), {current: null, temp: 2, max: null});
});
