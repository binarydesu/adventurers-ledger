// Items that hold one spell of choice, besides the scrolls. All items are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {spellHolder} from "../../shared/engine/spell-holders.js";
import {scrollSpells} from "../../shared/engine/scrolls.js";
import {creditEntry, parseNewItem, takeEntry} from "../../shared/treasury.js";
import {validateCharacter} from "../../shared/character.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {keeperCase} from "../helpers/keeper.mjs";

const spell = (name, level, school = "V") => ({name, source: "TST", level, school, entries: ["Test."], time: [{number: 1, unit: "action"}]});
const change = data => data.spell.push(spell("Spark Nought", 0), spell("Spark One", 1), spell("Ward One", 1, "A"), spell("Spark Three", 3));
const STAFF = {name: "Bound Staff", charges: 6, recharge: "dawn", entries: [
	"Bound into this staff is a {@filter level 3 spell|spells|level=3}. While holding the staff, you can expend 1 charge to cast its spell.",
	"The spell's saving throw DC is 15, and its attack bonus is {@hit 7}.",
]};
const INK = {name: "Ink Mark", entries: [
	"This mark contains a single 1st level spell. Once the spell ends, the mark vanishes.", "The Save DC is 13 and the attack bonus is +5.",
]};
const holder = text => spellHolder({entries: [text]});

test("the text says the levels, the price and the schools", () => {
	assert.deepEqual(spellHolder(STAFF), {least: 3, most: 3, charges: 1, schools: null});
	assert.deepEqual(spellHolder(INK), {least: 1, most: 1, charges: null, schools: null});
	assert.deepEqual(holder("Bound into this weapon is a cantrip of the {@filter Abjuration or Illusion|spells|school=A;I|level=0} school."), {
		least: 0, most: 0, charges: null, schools: ["A", "I"],
	});
	assert.deepEqual(holder("The bottle can store one spell of up to 5th level at a time."), {least: 0, most: 5, charges: null, schools: null});
	assert.deepEqual(holder("This mark contains the essence of a level 1-3 spell chosen by its maker."), {least: 1, most: 3, charges: null, schools: null});
	for (const text of ["The bottle contains a breath of air.", "The wand has 3 charges.", "The ring stores spells cast into it."]) assert.equal(holder(text), null, text);
	assert.equal(spellHolder({}), null);
});

for (const ruleset of ["2014", "2024"]) {
	const caseOf = (item, key) => {
		const {char, idx} = keeperCase({ruleset, items: [item], change});
		if (key) char.inventory[0].spell = key;
		return {char, idx, sheet: evaluate(char, idx).sheet};
	};

	test(`the chosen spell is one of the character, with the numbers of the item (${ruleset})`, () => {
		const {sheet} = caseOf(STAFF, "spark three|tst");
		const [one] = sheet.spellcasting.itemSpells;
		assert.deepEqual([one.name, one.usage, one.dc, one.attack], ["Spark Three", {id: "charge", count: 1}, 15, 7]);
		const {state, name, level, isHolder} = sheet.inventory[0].scroll;
		assert.deepEqual({state, name, level, isHolder}, {state: "held", name: "Spark Three", level: 3, isHolder: true});
		const mark = caseOf(INK, "ward one|tst").sheet.spellcasting.itemSpells[0];
		assert.deepEqual([mark.name, mark.dc, mark.attack], ["Ward One", 13, 5]);
	});

	test(`without a spell, or with one that the item cannot hold, the choice is open (${ruleset})`, () => {
		for (const key of [null, "spark one|tst"]) {
			const {sheet} = caseOf(STAFF, key);
			assert.equal(sheet.inventory[0].scroll.state, "none");
			assert.deepEqual(sheet.spellcasting.itemSpells, []);
		}
		assert.equal(caseOf(STAFF, "gone|tst").sheet.inventory[0].scroll.state, "missing");
	});
}

test("the list of the picker has the levels and the schools of the item", () => {
	const {idx} = keeperCase({change});
	const names = about => scrollSpells(idx, {ruleset: "2024", policy: null, ...about}).map(one => one.spell.name).filter(name => /^(?:Spark|Ward) /.test(name));
	assert.deepEqual(names({level: 3, least: 0}), ["Spark Nought", "Spark One", "Spark Three", "Ward One"]);
	assert.deepEqual(names({level: 1, schools: ["A"]}), ["Ward One"]);
	assert.deepEqual(names({level: 3}), ["Spark Three"]);
});

test("a magic variant keeps its spell in the character and on the way through the treasury", () => {
	const {char} = keeperCase({});
	const sword = {id: "s", variant: "bound weapon|tst", base: "longsword|tst", spell: "spark one|tst", qty: 1, equipped: false, attuned: false, notes: null};
	assert.equal(validateCharacter({...char, inventory: [sword]}).inventory[0].spell, "spark one|tst");
	const loot = parseNewItem({name: "Sword", variant: sword.variant, base: sword.base, spell: sword.spell}, "l1");
	const {taken} = takeEntry([loot], {itemId: "l1", qty: 1});
	assert.equal(creditEntry({...char, inventory: []}, taken, 1, () => "n").inventory[0].spell, "spark one|tst");
});

test("an item can hold a spell from the lists of some classes, free once for each long rest", () => {
	const PRIMER = {name: "Oak Primer", entries: [
		"If you study the primer at the end of a long rest, you can choose one 1st-level spell from the keeper or oak singer spell list.",
		"Before you finish your next long rest, you can cast the chosen spell once without a spell slot if you are holding the primer.",
	]};
	assert.equal(spellHolder(PRIMER), null, "the name of a class is one word");
	const entries = [PRIMER.entries[0].replace("oak singer", "singer"), PRIMER.entries[1]];
	assert.deepEqual(spellHolder({entries}), {least: 1, most: 1, charges: null, schools: null, classes: ["keeper", "singer"], isOnceARest: true});
	for (const ruleset of ["2014", "2024"]) {
		const {char, idx} = keeperCase({ruleset, items: [{...PRIMER, entries}], change});
		idx.spells.get("spark one|tst")._classes = ["singer|tst"];
		const found = scrollSpells(idx, {ruleset: "2024", policy: null, level: 1, classes: ["keeper", "singer"]}).map(({spell: {name}}) => name);
		assert.ok(found.includes("Spark One") && !found.includes("Ward One"), ruleset);
		char.inventory[0].spell = "ward one|tst";
		assert.equal(evaluate(char, idx).sheet.inventory[0].scroll.state, "none");
		char.inventory[0].spell = "spark one|tst";
		const {sheet} = evaluate(char, idx);
		assert.equal(sheet.spellcasting.itemSpells[0].name, "Spark One");
		assert.deepEqual(sheet.resources.map(({name, max, recharge}) => [name, max, recharge]), [["Oak Primer: Spark One", 1, "long"]]);
	}
});
