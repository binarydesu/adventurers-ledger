// The martial arts die in the normal and in the two-handed damage of a monk weapon.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {criticalDice} from "../../shared/dice.js";

let idx;
before(async () => {
	const data = JSON.parse((await fixtureIndex()).res.json);
	// This class gets a better die at each level: 1d4, 1d6, 1d8, 1d10.
	const rows = Array.from({length: 20}, (_, i) => [{type: "dice", toRoll: [{number: 1, faces: Math.min(10, 4 + 2 * i)}]}]);
	data.class.push({name: "Monk", source: "HB", hd: {number: 1, faces: 8}, proficiency: ["str", "dex"], startingProficiencies: {weapons: ["simple"]}, classFeatures: [], classTableGroups: [{colLabels: ["Martial Arts"], rows}]});
	data.class.push({name: "Bruiser", source: "HB", hd: {number: 1, faces: 8}, proficiency: ["str", "con"], startingProficiencies: {armor: ["light"]}, classFeatures: [], classTableGroups: [{colLabels: ["Fisticuffs"], rows: rows.map(() => ["{@dice 1d8}"])}]});
	const staff = {source: "HB", type: "M", rarity: "none", weapon: true, weaponCategory: "simple", property: ["V"], dmg1: "1d6", dmg2: "1d8", dmgType: "B"};
	data.baseitem.push({...staff, name: "Test Staff"}, {...staff, name: "Odd Staff", dmg2: 8}, {...staff, name: "Light Staff", property: ["V", "L"]});
	idx = createIndex(data);
});

/** The attack with the weapon for a character with Dexterity 14 and this number of levels. */
const attack = (level, weapon, {cls = "monk|hb", ruleset = "2014", more = [], qty = 1} = {}) => evaluate({
	...newCharacter({ruleset}), abilities: {method: "manual", base: {str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 10}},
	levels: Array.from({length: level}, () => ({class: cls, hp: null})),
	inventory: [weapon, ...more].map((ref, i) => ({id: `i${i}`, ref, qty: i ? 1 : qty, equipped: true})),
}, idx).sheet.attacks.find(a => a.id === "i0");
const damage = (...args) => (({damage: one, versatile}) => [one, versatile])(attack(...args));

test("the two-handed damage takes the martial arts die when it is better", () => {
	for (const ruleset of ["2014", "2024"]) assert.deepEqual(damage(4, "test staff|hb", {ruleset}), ["1d10+2", "1d10+2"], ruleset);
});

test("a versatile die that is better than the martial arts die stays", () => {
	assert.deepEqual(damage(1, "test staff|hb"), ["1d6+2", "1d8+2"], "1d4");
	assert.deepEqual(damage(2, "test staff|hb"), ["1d6+2", "1d8+2"], "1d6");
	assert.deepEqual(damage(3, "test staff|hb"), ["1d8+2", "1d8+2"], "1d8");
});

test("a weapon that is no monk weapon works as before", () => {
	assert.deepEqual(damage(4, "longsword|tst"), ["1d8", "1d10"], "a martial weapon");
	assert.deepEqual(damage(4, "test staff|hb", {cls: "fighter|tst"}), ["1d6", "1d8"], "no martial arts");
	assert.deepEqual(damage(4, "test staff|hb", {more: ["leather armor|tst"]}), ["1d6", "1d8"], "with armor");
	assert.deepEqual(damage(4, "dagger|tst"), ["1d10+2", null], "a weapon for one hand gets no second line");
});

test("the critical damage doubles the better die, and the off-hand damage works as before", () => {
	const a = attack(4, "light staff|hb", {qty: 2});
	assert.equal(criticalDice(a.versatile), "2d10+2");
	assert.equal(a.offhand, "1d10");
});

test("a versatile die with a wrong type does not stop the engine", () => {
	assert.equal(damage(4, "odd staff|hb")[0], "1d10+2");
});

test("the die of the column Fisticuffs counts for the unarmed strike without a shield and in light armor", () => {
	const strikeWith = (ruleset, ...gear) => evaluate({
		...newCharacter({ruleset}), abilities: {method: "manual", base: {str: 14, dex: 18, con: 10, int: 10, wis: 10, cha: 10}},
		levels: [{class: "bruiser|hb", hp: null}], inventory: gear.map((ref, i) => ({id: `i${i}`, ref, qty: 1, equipped: true})),
	}, idx).sheet.attacks.find(a => a.unarmed);
	for (const ruleset of ["2014", "2024"]) {
		assert.equal(strikeWith(ruleset).damage, "1d8+2", "with Strength");
		assert.equal(strikeWith(ruleset, "leather armor|tst").damage, "1d8+2");
		assert.equal(strikeWith(ruleset, "shield|tst").damage, "3");
	}
});
