// Split a stack of the inventory, and combine equal stacks (shared/engine/stacks.js).
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {newCharacter, validateCharacter} from "../../shared/character.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {combineEntries, equalStacks, splitEntry} from "../../shared/engine/stacks.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const entry = (id, extra) => ({id, qty: 1, equipped: false, attuned: false, notes: null, ...extra});
const arrows = (id, qty, extra) => entry(id, {ref: "test arrow|tst", qty, ...extra});
const own = (id, qty, custom = {}, extra = {}) => entry(id, {custom: {name: "Ration", description: null, weight: 2, ...custom}, qty, ...extra});
const withItems = (inventory, more = {}) => ({...newCharacter({ruleset: "2024", name: "Packer"}), inventory, ...more});
const makeId = () => "new";
const sheetOf = char => evaluate(validateCharacter(char), idx).sheet;
const stacksOf = char => equalStacks(char.inventory, sheetOf(char).inventory);
const quantities = char => char.inventory.map(e => [e.id, e.qty]);

test("a split makes a second stack right after the first one, and the weight stays", () => {
	const char = withItems([own("r", 10), arrows("a", 20)]);
	const next = splitEntry(char, "r", 5, {makeId});
	assert.deepEqual(quantities(next), [["r", 5], ["new", 5], ["a", 20]]);
	assert.deepEqual(next.inventory[1].custom, char.inventory[0].custom);
	assert.equal(sheetOf(next).carry.weight, sheetOf(char).carry.weight);
	assert.deepEqual(quantities(char), [["r", 10], ["a", 20]], "the input stays");
});

test("a part goes into a bag or out of it", () => {
	const bag = entry("b", {ref: "test backpack|tst"});
	const packed = splitEntry(withItems([own("r", 10), bag]), "r", 4, {container: "b", makeId});
	assert.deepEqual(packed.inventory.map(e => e.container ?? null), [null, "b", null]);
	assert.equal(sheetOf(packed).inventory.find(e => e.id === "b").contentWeight, 8);
	const out = splitEntry(withItems([bag, own("r", 10, {}, {container: "b"})]), "r", 4, {makeId});
	assert.deepEqual(out.inventory.map(e => e.container ?? null), [null, "b", null]);
});

test("the first stack keeps what belongs to one item: equipped, attuned and spent charges", () => {
	const next = splitEntry(withItems([entry("d", {ref: "dagger|tst", qty: 3, equipped: true, attuned: true, name: "Fang", notes: "Sharp"})]), "d", 1, {makeId});
	const [first, second] = next.inventory;
	assert.deepEqual([first.equipped, first.attuned, second.equipped, second.attuned], [true, true, false, false]);
	assert.deepEqual([second.name, second.notes], ["Fang", "Sharp"]);
});

test("a split that leaves or moves nothing, or finds no room, gives null", () => {
	const char = withItems([own("r", 3)]);
	for (const count of [0, 3, 4, -1, 1.5, NaN]) assert.equal(splitEntry(char, "r", count), null, String(count));
	assert.equal(splitEntry(char, "gone", 1), null);
	const full = withItems(Array.from({length: 500}, (_, i) => own(`r${i}`, 2)));
	assert.equal(splitEntry(full, "r0", 1), null);
});

test("only equal things in the same place combine", () => {
	const scroll = (id, spell) => entry(id, {ref: "test scroll (level 1)|tst", spell});
	const bag = entry("b", {ref: "test backpack|tst"});
	assert.deepEqual(stacksOf(withItems([arrows("a", 5), own("r", 5), arrows("c", 2), own("s", 1)])), [["a", "c"], ["r", "s"]]);
	const apart = {
		"another place": [arrows("a", 5), bag, arrows("c", 5, {container: "b"})],
		"a note": [arrows("a", 5), arrows("c", 5, {notes: "Silver"})],
		"a name": [arrows("a", 5), arrows("c", 5, {name: "Silver arrow"})],
		"a weight": [arrows("a", 5), arrows("c", 5, {weight: 0})],
		"another own item": [own("r", 1), own("s", 1, {description: "Dwarven"})],
		"another spell": [scroll("a", "bolt|tst"), scroll("c", "spark|tst")],
		"a magic variant": [entry("a", {ref: "dagger|tst"}), entry("c", {variant: "+1 weapon|tst", base: "dagger|tst"})],
		bags: [bag, {...bag, id: "c"}],
		attunement: [entry("a", {ref: "cloak of testing|tst", attuned: true}), entry("c", {ref: "cloak of testing|tst"})],
		charges: ["a", "c"].map(id => own(id, 1, {name: "Wand", rules: {kind: "wand", charges: 3, recharge: "dawn"}})),
	};
	for (const [why, inventory] of Object.entries(apart)) assert.deepEqual(stacksOf(withItems(inventory)), [], why);
});

test("combined stacks add up, and a bow keeps its ammunition", () => {
	const bow = entry("bow", {ref: "longbow|tst", equipped: true, ammo: "c"});
	const char = withItems([bow, arrows("a", 5), arrows("c", 7, {equipped: true})]);
	const next = combineEntries(char, "a", ["a", "c"]);
	assert.deepEqual(quantities(next), [["bow", 1], ["a", 12]]);
	assert.equal(next.inventory[1].equipped, true);
	assert.deepEqual([sheetOf(next).attacks.find(a => a.id === "bow").ammo.id, sheetOf(next).attacks.find(a => a.id === "bow").ammo.qty], ["a", 12]);
	assert.equal(sheetOf(next).carry.weight, sheetOf(char).carry.weight);
	assert.equal(combineEntries(withItems([arrows("a", 99999), arrows("c", 1)]), "a", ["a", "c"]), null);
});

test("the builder takes back a split stack of the starting equipment, and no stack that has other things in it", () => {
	const gear = ids => ({startingGear: {ids, cp: 0}});
	assert.deepEqual(splitEntry(withItems([own("r", 4)], gear(["r"])), "r", 2, {makeId}).startingGear.ids, ["r", "new"]);
	assert.deepEqual(splitEntry(withItems([own("r", 4)], gear(["x"])), "r", 2, {makeId}).startingGear.ids, ["x"]);
	const two = ids => combineEntries(withItems([own("r", 4), own("s", 1)], gear(ids)), "r", ["r", "s"]).startingGear.ids;
	assert.deepEqual(two(["r", "s", "x"]), ["r", "x"]);
	assert.deepEqual(two(["r", "x"]), ["x"]);
	assert.equal(splitEntry(withItems([own("r", 4)]), "r", 2).startingGear, undefined);
});

for (const ruleset of ["2014", "2024"]) {
	test(`split and combine give back the same inventory (${ruleset})`, () => {
		const char = {...withItems([own("r", 10)]), ruleset};
		const split = splitEntry(char, "r", 5, {makeId});
		assert.deepEqual(stacksOf(split), [["r", "new"]]);
		assert.deepEqual(combineEntries(split, "r", ["r", "new"]).inventory, char.inventory);
	});
}
