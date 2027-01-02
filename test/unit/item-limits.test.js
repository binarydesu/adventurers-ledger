// The fields of an item have a bonus that its text can give only for a time, against something or for one roll. Such a bonus
// is not in the numbers of the sheet, but a note with its condition. All items are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {forbiddenForBonus, withLastingBonuses} from "../../shared/engine/item-limits.js";
import {runKeeper} from "../helpers/keeper.mjs";

const BOTH = ["2014", "2024"];
const ABILITIES = {method: "manual", base: {str: 10, dex: 16, con: 10, int: 10, wis: 10, cha: 10}};
const sheetWith = (items, ruleset, more = {}) => runKeeper({items, ruleset, ...more, char: {abilities: ABILITIES, ...more.char}}).sheet;
/** The fields that stay, without the text. */
const kept = (fields, ...entries) => {
	const item = withLastingBonuses({name: "Moss Charm", ...fields, entries});
	return Object.keys(fields).filter(field => item[field]);
};

test("a bonus to the armor class against some attacks or for a time is none that always counts", () => {
	const ac = {bonusAc: "+2"};
	for (const text of [
		"You gain a +2 bonus to AC against ranged attacks while you wield this shield.",
		"When you are hit by an attack, you gain a +2 bonus to AC against that attack.",
		"As a reaction, you gain a +2 bonus to AC until the start of your next turn.",
		"You gain a +2 bonus to AC for 1 minute.",
	]) assert.deepEqual(kept(ac, text), [], text);
	for (const text of [
		"You gain a +2 bonus to AC while wearing this cloak.",
		"While you wear this cloak, you gain a +2 bonus to AC.",
		"You have a +2 bonus to AC and to saving throws against spells.",
		"The cloak is green.",
	]) assert.deepEqual(kept(ac, text), ["bonusAc"], text);
	assert.deepEqual(kept(ac, "You gain a +2 bonus to AC against ranged attacks. This bonus is in addition to the shield's normal bonus to AC."), []);
});

test("one sentence that gives the bonus all the time is enough", () => {
	assert.deepEqual(kept({bonusAc: "+1"}, "You gain a +1 bonus to AC while you wear it.", "When you are hit, you gain a +1 bonus to AC until your next turn."), ["bonusAc"]);
});

test("a bonus to one save is none to all saves", () => {
	const save = {bonusSavingThrow: "+1"};
	assert.deepEqual(kept(save, "You gain a +1 bonus to Wisdom saving throws."), []);
	assert.deepEqual(kept(save, "You gain a +1 bonus to death saving throws."), []);
	assert.deepEqual(kept(save, "You gain a +1 bonus to saving throws."), ["bonusSavingThrow"]);
});

test("a speed for the time after an action is none that always counts, but a drink in use counts", () => {
	const speed = {modifySpeed: {equal: {fly: "walk"}}};
	const text = "You can use an action to speak its name. You then have a flying speed equal to your walking speed for 1 hour.";
	assert.deepEqual(kept(speed, text), []);
	assert.ok(withLastingBonuses({...speed, type: "P", entries: [text]}).modifySpeed);
	assert.deepEqual(kept(speed, "While you wear these boots, you have a flying speed equal to your walking speed."), ["modifySpeed"]);
});

test("what a card of a deck or a row of a table gives is no bonus of the item", () => {
	const table = {type: "table", colLabels: ["d4", "Effect"], rows: [["1", "You gain a +1 bonus to AC."]]};
	assert.deepEqual(kept({bonusAc: "+1"}, "When you open the box, roll on the table below.", table), []);
});

for (const ruleset of BOTH) {
	test(`${ruleset}: the sheet has the limited bonus as a note and not in the number`, () => {
		const shieldOf = entries => [{name: "Moss Charm", bonusAc: "+2", entries: [entries]}];
		const limited = sheetWith(shieldOf("You gain a +2 bonus to AC against ranged attacks while you wear this charm."), ruleset);
		assert.equal(limited.ac.value, 13);
		const [note] = limited.rollNotes;
		assert.deepEqual([note.name, note.value, note.targets], ["Moss Charm", "2", ["ac"]]);
		assert.match(note.condition, /against ranged attacks/);
		const always = sheetWith(shieldOf("While you wear this charm, you gain a +2 bonus to AC."), ruleset);
		assert.equal(always.ac.value, 15);
		assert.deepEqual(always.rollNotes || [], [], "the number has it, so no note repeats it");
	});

	test(`${ruleset}: a bonus that needs no armor looks at what the character wears`, () => {
		const bands = {name: "Moss Bands", bonusAc: "+2", entries: ["While you wear these bands, you gain a +2 bonus to AC if you are wearing no armor and using no shield."]};
		const ac = (worn, item = bands) => sheetWith([item], ruleset, {cls: {startingProficiencies: {armor: ["light", "shield"]}}, char: {inventory: [{id: "b", ref: "moss bands|hb", qty: 1, equipped: true, attuned: true},
			...worn.map((ref, i) => ({id: `w${i}`, ref, qty: 1, equipped: true}))]}}).ac.value;
		assert.equal(ac([]), 15);
		assert.equal(ac(["shield|tst"]), 15, "13 and 2 for the shield, without the bands");
		const loose = {...bands, entries: ["While you wear these bands, you gain a +2 bonus to AC if you aren't wearing armor."]};
		assert.equal(ac(["shield|tst"], loose), 17, "its text has nothing against a shield");
	});

	test(`${ruleset}: a bonus to death saving throws counts only there`, () => {
		const sheet = sheetWith([{name: "Moss Charm", bonusSavingThrow: "+1", entries: ["You gain a +1 bonus to death saving throws."]}], ruleset);
		assert.deepEqual([sheet.saves.wis.total, sheet.deathSave.total], [0, 1]);
	});

	test(`${ruleset}: the extra damage of an item is on the sheet`, () => {
		const sheet = sheetWith([{name: "Moss Ring", entries: ["Once per turn when you hit a creature with an attack, you can deal an extra 9 (2d8) radiant damage to the target."]}], ruleset);
		assert.deepEqual(sheet.hitDamage.map(({name, rolls, isOnce}) => [name, rolls[0].value, rolls[0].types, isOnce]), [["Moss Ring", "2d8", ["radiant"], true]]);
	});
}

test("only a bonus whose every sentence is about no armor forbids armor", () => {
	assert.equal(forbiddenForBonus({bonusAc: "+1", entries: ["You gain a +1 bonus to AC."]}), null);
	assert.deepEqual(forbiddenForBonus({bonusAc: "+1", entries: ["You gain a +1 bonus to AC while you wear no armor."]}), {armor: true, shield: false});
	assert.equal(forbiddenForBonus({entries: ["You wear no armor."]}), null);
});

test("an item with entries in a wrong form keeps its bonus", () => {
	for (const entries of [undefined, {}, [null], [{type: "table", rows: null}], [7]]) {
		assert.equal(withLastingBonuses({name: "Moss", bonusAc: "+1", modifySpeed: {static: {fly: 30}}, entries}).bonusAc, "+1");
	}
});
