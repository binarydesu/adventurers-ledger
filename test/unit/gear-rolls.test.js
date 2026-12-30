// What worn armor and heavy weapons do to the rolls, and the reasons that the sheet names. All data are invented.
import assert from "node:assert/strict";
import {test} from "node:test";
import {d20Tags, rollReasons, shownEffects} from "../../shared/engine/roll-mods.js";
import {runKeeper} from "../helpers/keeper.mjs";

const both = (name, check) => {
	for (const ruleset of ["2014", "2024"]) test(`${name} (${ruleset})`, () => check(ruleset));
};
const base = {str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8};
const HEAVY = {name: "Slab Mail", type: "HA", ac: 16, stealth: true};
const MEDIUM = {name: "Scale Coat", type: "MA", ac: 14, stealth: true};
const SHIELD = {name: "Door", type: "S", ac: 2};
const MAUL = {name: "Big Maul", type: "M", weapon: true, weaponCategory: "martial", property: ["H", "2H"], dmg1: "2d6", dmgType: "B"};
const BOW = {name: "Big Bow", type: "R", weapon: true, weaponCategory: "martial", property: ["H", "2H", "A"], dmg1: "1d8", dmgType: "P", range: "150/600", ammoType: "arrow|tst"};
const trained = armor => ({startingProficiencies: {armor, weapons: ["martial"]}});
const sheetOf = (ruleset, {armor = [], scores = {}, char = {}, ...opts}) => runKeeper({
	...opts, ruleset, cls: trained(armor), char: {abilities: {method: "manual", base: {...base, ...scores}}, ...char},
}).sheet;
/** Who gives the disadvantage of a roll. */
const badFor = (sheet, tags, mods = []) => rollReasons([...sheet.rollMods, ...mods], tags).disadvantage.map(({name, note}) => [name, note]);
const attackOf = (sheet, name) => sheet.attacks.find(a => a.name === name);

both("armor without training: disadvantage on each roll with Strength or Dexterity, and the armor is the reason", ruleset => {
	const sheet = sheetOf(ruleset, {items: [HEAVY]});
	const reason = [["Slab Mail", "untrained"]];
	for (const ability of ["str", "dex"]) {
		assert.deepEqual(badFor(sheet, d20Tags.save(ability)), reason);
		assert.deepEqual(badFor(sheet, d20Tags.check(ability)), reason);
		assert.deepEqual(badFor(sheet, d20Tags.attack(ability)), reason);
	}
	for (const ability of ["con", "int", "wis", "cha"]) {
		assert.deepEqual([d20Tags.save, d20Tags.check, d20Tags.attack].flatMap(tags => badFor(sheet, tags(ability))), []);
	}
	assert.deepEqual(badFor(sheet, d20Tags.skill("athletics", "str")), reason);
	assert.deepEqual(badFor(sheet, d20Tags.initiative), reason);
	assert.deepEqual(badFor(sheetOf(ruleset, {items: [HEAVY], armor: ["heavy"]}), d20Tags.save("dex")), []);
});

test("a shield without training gives the disadvantage only in the 2014 rules", () => {
	assert.deepEqual(badFor(sheetOf("2014", {items: [SHIELD]}), d20Tags.save("str")), [["Door", "untrained"]]);
	assert.deepEqual(badFor(sheetOf("2024", {items: [SHIELD]}), d20Tags.save("str")), []);
	assert.deepEqual(badFor(sheetOf("2014", {items: [SHIELD], armor: ["shield"]}), d20Tags.save("str")), []);
});

both("armor that the character does not wear, and armor under a form, changes no roll", ruleset => {
	const bag = {inventory: [{id: "i0", ref: "slab mail|hb", qty: 1, equipped: false}]};
	assert.deepEqual(sheetOf(ruleset, {items: [HEAVY], char: bag}).rollMods, []);
	const state = {wildShape: {form: "wolf|tst", name: "Wolf", hp: 5, hpMax: 5, pool: true}};
	assert.deepEqual(sheetOf(ruleset, {items: [HEAVY], char: {state}}).rollMods, []);
});

both("loud armor: disadvantage on Stealth, and no other skill", ruleset => {
	const sheet = sheetOf(ruleset, {items: [HEAVY], armor: ["heavy"]});
	assert.deepEqual(badFor(sheet, d20Tags.skill("stealth", "dex")), [["Slab Mail", "armorStealth"]]);
	assert.deepEqual(badFor(sheet, d20Tags.skill("acrobatics", "dex")), []);
	assert.deepEqual(shownEffects(sheet.rollMods, d20Tags.skill("stealth", "dex")), {dice: "", mode: "disadvantage", fails: false, names: ["Slab Mail"]});
	assert.deepEqual(sheetOf(ruleset, {items: [{...HEAVY, stealth: false}], armor: ["heavy"]}).rollMods, []);
	assert.deepEqual(sheetOf(ruleset, {items: [{...HEAVY, entries: ["This armor doesn't impose disadvantage on Dexterity (Stealth) checks."]}], armor: ["heavy"]}).rollMods, []);
});

both("a feature takes the disadvantage of one kind of armor away, and the sheet names it", ruleset => {
	const features = [{name: "Soft Steps", entries: ["Wearing medium armor doesn't impose disadvantage on your Dexterity (Stealth) checks."]}];
	const quiet = sheetOf(ruleset, {items: [MEDIUM], armor: ["medium"], features});
	assert.deepEqual(quiet.rollMods, []);
	assert.deepEqual(quiet.withoutEffect, [{name: "Scale Coat", note: "armorStealth", by: ["Soft Steps"]}]);
	assert.equal(sheetOf(ruleset, {items: [HEAVY], armor: ["heavy"], features}).rollMods.length, 1);
});

both("advantage and disadvantage: the roll is normal, and both reasons stay", ruleset => {
	const features = [{name: "Shadow Step", entries: ["You have advantage on Dexterity (Stealth) checks."]}];
	const sheet = sheetOf(ruleset, {items: [HEAVY], armor: ["heavy"], features});
	const {mode, advantage, disadvantage} = rollReasons(sheet.rollMods, d20Tags.skill("stealth", "dex"));
	assert.deepEqual([mode, advantage.map(r => r.name), disadvantage.map(r => r.name)], ["normal", ["Shadow Step"], ["Slab Mail"]]);
	assert.equal(shownEffects(sheet.rollMods, d20Tags.skill("stealth", "dex")).mode, null);
});

test("2014: a heavy weapon is too large for a small character, and the scores do not count", () => {
	const small = sheetOf("2014", {items: [MAUL, BOW], species: {size: ["S"]}, scores: {str: 18, dex: 18}});
	for (const name of ["Big Maul", "Big Bow"]) assert.deepEqual(attackOf(small, name).mods.map(m => [m.name, m.note, m.mode]), [[name, "heavySize", "disadvantage"]]);
	assert.equal(attackOf(sheetOf("2014", {items: [MAUL], scores: {str: 8}}), "Big Maul").mods, undefined);
});

test("2024: a heavy weapon needs a score of 13, and the size does not count", () => {
	const weak = sheetOf("2024", {items: [MAUL, BOW], scores: {str: 12, dex: 12}});
	assert.deepEqual(["Big Maul", "Big Bow"].map(name => attackOf(weak, name).mods[0].note), ["heavyStr", "heavyDex"]);
	const strong = sheetOf("2024", {items: [MAUL, BOW], species: {size: ["S"]}, scores: {str: 13, dex: 12}});
	assert.deepEqual(["Big Maul", "Big Bow"].map(name => attackOf(strong, name).mods?.[0].note), [undefined, "heavyDex"]);
	assert.deepEqual(badFor(weak, d20Tags.attack("str"), attackOf(weak, "Big Maul").mods), [["Big Maul", "heavyStr"]]);
	assert.deepEqual(badFor(weak, d20Tags.attack("str"), attackOf(weak, "Unarmed Strike")?.mods), []);
});

both("the disadvantage counts for the passive value too", ruleset => {
	const effects = [{id: "a", name: "Fog", changes: [{target: "skill.perception", mode: "disadvantage"}]}];
	const {passives, skills} = sheetOf(ruleset, {char: {effects, state: {activeEffects: ["a"]}}});
	assert.equal(passives.perception, 5 + skills.perception.total);
	assert.deepEqual(passives.parts.perception.at(-1), {label: "disadvantage", value: -5});
});
