import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers.mjs";
import {newCharacter, validateCharacter} from "../../shared/character.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {moveEntry, removeEntries, setBagMark, isBag, isContainerItem} from "../../shared/engine/bags.js";
import {giveBack} from "../../shared/engine/shop.js";
import {replaceStartingEquipment} from "../../shared/engine/equipment.js";
import {creditEntry} from "../../shared/treasury.js";
import {exportFoundryActor} from "../../shared/foundry.js";
import {importFoundryActor} from "../../shared/foundry-import.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const entry = (id, extra) => ({id, qty: 1, equipped: false, attuned: false, notes: null, ...extra});
const custom = (id, name, extra = {}, weight = 0) => entry(id, {custom: {name, description: null, weight}, ...extra});
const withInventory = inventory => ({...newCharacter({ruleset: "2024", name: "Packer"}), inventory});
const valid = inventory => validateCharacter(withInventory(inventory)).inventory;
/** id -> id of the bag it is in, for the entries that are in a bag. */
const places = inventory => Object.fromEntries(inventory.filter(e => e.container).map(e => [e.id, e.container]));

test("validateCharacter: an old inventory gets no new fields", () => {
	const [out] = valid([entry("a", {ref: "longsword|tst"})]);
	assert.deepEqual(Object.keys(out).sort(), ["attuned", "equipped", "id", "notes", "qty", "ref"]);
});

test("validateCharacter keeps a bag mark and a good reference", () => {
	const out = valid([custom("s", "Saddlebags", {bag: true}), entry("a", {ref: "dagger|tst", container: "s"}), entry("p", {ref: "test backpack|tst"}), entry("b", {ref: "shield|tst", container: "p"})]);
	assert.equal(out[0].bag, true);
	assert.deepEqual(places(out), {a: "s", b: "p"});
	assert.deepEqual(valid(out), out, "a second run changes nothing");
});

test("validateCharacter drops references that cannot hold and keeps every entry", () => {
	const lost = valid([custom("a", "A", {container: "gone"}), custom("b", "B", {container: "b"})]);
	assert.deepEqual(places(lost), {});
	assert.equal(lost.length, 2);
	// A marked bag never goes into a bag.
	assert.deepEqual(places(valid([custom("s", "S", {bag: true}), custom("t", "T", {bag: true, container: "s"})])), {});
	// An entry that holds others goes into no bag: the chain loses its upper link only.
	assert.deepEqual(places(valid([custom("a", "A"), custom("b", "B", {container: "a"}), custom("c", "C", {container: "b"})])), {c: "b"});
	// A circle.
	assert.deepEqual(places(valid([custom("a", "A", {container: "b"}), custom("b", "B", {container: "a"})])), {});
});

test("validateCharacter takes only text for a reference and only true for a bag mark", () => {
	for (const container of [5, true, {}, ["a"], "", "x".repeat(41), null]) {
		const out = valid([custom("a", "A", {bag: true}), custom("b", "B", {container})]);
		assert.equal(Object.hasOwn(out[1], "container"), false, JSON.stringify(container));
	}
	for (const bag of ["yes", 1, {}, false]) assert.equal(Object.hasOwn(valid([custom("a", "A", {bag})])[0], "bag"), false, JSON.stringify(bag));
	for (const container of ["__proto__", "constructor", "toString"]) assert.deepEqual(places(valid([custom("a", "A", {container})])), {});
});

test("moveEntry puts an entry into a bag, into another one and out again", () => {
	const inv = [custom("s", "S", {bag: true}), custom("t", "T", {bag: true}), custom("a", "A")];
	const inS = moveEntry(inv, "a", "s");
	assert.deepEqual(places(inS), {a: "s"});
	assert.deepEqual(places(moveEntry(inS, "a", "t")), {a: "t"});
	assert.deepEqual(moveEntry(inS, "a", null), inv);
	assert.deepEqual(places(inv), {}, "input is not changed");
	assert.deepEqual(places(moveEntry(inv, "t", "s")), {}, "a marked bag stays out");
	assert.deepEqual(places(moveEntry(inv, "a", "gone")), {});
	assert.deepEqual(places(moveEntry(inv, "a", "a")), {});
});

test("removing a bag or its mark moves the contents out", () => {
	const inv = [custom("s", "S", {bag: true}), custom("a", "A", {container: "s"}), custom("b", "B", {container: "s"})];
	assert.deepEqual(removeEntries(inv, ["s"]), [custom("a", "A"), custom("b", "B")]);
	assert.deepEqual(setBagMark(inv, "s", false), [custom("s", "S"), custom("a", "A"), custom("b", "B")]);
	const marked = setBagMark([custom("t", "T", {bag: true}), custom("x", "X", {container: "t"})], "x", true);
	assert.deepEqual(marked[1], custom("x", "X", {bag: true}), "a new bag leaves the bag that it was in");
});

test("the shop return and new starting equipment keep the contents of a bag that goes", () => {
	const char = withInventory([entry("p", {ref: "test backpack|tst"}), custom("a", "A", {container: "p"})]);
	assert.deepEqual(giveBack(char, "p", 200).inventory, [custom("a", "A")]);
	const redone = replaceStartingEquipment({...char, startingGear: {ids: ["p"], cp: 0}}, idx, []);
	assert.deepEqual(redone.char.inventory, [custom("a", "A")]);
});

const sheetOf = inventory => evaluate(validateCharacter(withInventory(inventory)), idx).sheet;
const rowOf = (sheet, id) => sheet.inventory.find(i => i.id === id);

test("evaluate: the data and the mark make bags, with the weight of their contents", () => {
	const sheet = sheetOf([
		entry("p", {ref: "test backpack|tst"}), // 5 lb.
		entry("a", {ref: "longsword|tst", qty: 2, container: "p"}), // 6 lb.
		entry("b", {ref: "chain mail|tst", container: "p"}), // 55 lb.
		custom("s", "Saddlebags", {bag: true}, 8),
		custom("c", "Rock", {}, 10),
	]);
	assert.equal(rowOf(sheet, "p").bag, true);
	assert.equal(rowOf(sheet, "p").contentWeight, 61);
	assert.equal(rowOf(sheet, "p").weightless, false);
	assert.equal(rowOf(sheet, "a").container, "p");
	assert.equal(rowOf(sheet, "s").bag, true);
	assert.equal(rowOf(sheet, "s").contentWeight, 0);
	assert.equal(rowOf(sheet, "c").bag, false);
	assert.equal(rowOf(sheet, "c").container, null);
	assert.equal(sheet.carry.weight, 5 + 6 + 55 + 8 + 10);
});

test("evaluate: contents without weight do not count, the bag itself does", () => {
	const sheet = sheetOf([entry("h", {ref: "test sack of holding|tst"}), entry("a", {ref: "chain mail|tst", container: "h"}), entry("b", {ref: "longsword|tst"})]);
	assert.equal(rowOf(sheet, "h").weightless, true);
	assert.equal(rowOf(sheet, "h").contentWeight, 55);
	assert.equal(sheet.carry.weight, 15 + 3);
	// Without a sack (quantity 0) the contents weigh again.
	assert.equal(sheetOf([entry("h", {ref: "test sack of holding|tst", qty: 0}), entry("a", {ref: "chain mail|tst", container: "h"})]).carry.weight, 55);
});

test("evaluate: a reference to something that is no bag counts as not in a bag", () => {
	const sheet = sheetOf([
		entry("x", {ref: "longsword|tst"}),
		custom("a", "A", {container: "x"}, 1),
		entry("h", {ref: "test sack of holding|tst"}),
		entry("p", {ref: "test backpack|tst", container: "h"}), // a bag from the data in a bag
		entry("u", {ref: "no such bag|tst"}),
		custom("b", "B", {container: "u"}, 2),
	]);
	assert.equal(rowOf(sheet, "a").container, null);
	assert.equal(rowOf(sheet, "p").container, null);
	assert.equal(rowOf(sheet, "b").container, null);
	assert.equal(sheet.carry.weight, 3 + 1 + 15 + 5 + 2);
});

test("evaluate: equipped and attuned items stay effective in a bag", () => {
	const gear = container => [
		entry("p", {ref: "test sack of holding|tst"}),
		entry("a", {ref: "chain mail|tst", equipped: true, ...(container ? {container} : {})}),
		entry("c", {ref: "cloak of testing|tst", equipped: true, attuned: true, ...(container ? {container} : {})}),
	];
	const loose = sheetOf(gear(null));
	const packed = sheetOf(gear("p"));
	assert.equal(packed.ac.value, loose.ac.value);
	assert.equal(packed.attunement.count, 1);
});

const makeIds = () => {
	let n = 0;
	return () => `new${++n}`;
};
const loot = (name, qty = 1, key = null, extra = {}) => ({id: `loot-${name}`, name, qty, note: null, key, ...extra});

test("a bag from the treasury arrives with its contents inside", () => {
	const bag = loot("Pouch", 1, null, {contents: [loot("Silver key"), loot("Dagger", 2, "dagger|tst"), loot("Dagger", 1, "dagger|tst")]});
	const own = withInventory([entry("d", {ref: "dagger|tst"})]);
	const out = validateCharacter(creditEntry(own, bag, 1, makeIds())).inventory;
	const pouch = out.find(e => e.custom?.name === "Pouch");
	assert.equal(pouch.bag, true);
	assert.deepEqual(out.filter(e => e.container === pouch.id).map(e => [e.custom?.name || e.ref, e.qty]), [["Silver key", 1], ["dagger|tst", 3]]);
	assert.deepEqual(out[0], entry("d", {ref: "dagger|tst"}), "the loose daggers stay as they were");
	assert.equal(own.inventory.length, 1, "input is not changed");
});

test("a bag from the treasury gets its own entry, also when it is empty", () => {
	const own = withInventory([entry("p", {ref: "test backpack|tst"})]);
	const out = validateCharacter(creditEntry(own, loot("Test Backpack", 1, "test backpack|tst", {contents: []}), 1, makeIds())).inventory;
	assert.equal(out.length, 2);
	assert.equal(out[0].qty, 1);
	assert.equal(out[1].bag, true);
});

test("a loose item from the treasury joins only a loose entry that is no bag", () => {
	const own = withInventory([
		custom("s", "S", {bag: true}),
		entry("in", {ref: "dagger|tst", container: "s"}),
		entry("mine", {ref: "test backpack|tst", bag: true}),
		entry("full", {ref: "pouch|tst"}),
		custom("x", "X", {container: "full"}),
	]);
	let out = creditEntry(own, loot("Dagger", 1, "dagger|tst"), 1, makeIds());
	out = creditEntry(out, loot("Test Backpack", 1, "test backpack|tst"), 1, () => "new-pack");
	out = creditEntry(out, loot("Pouch", 1, "pouch|tst"), 1, () => "new-pouch");
	assert.deepEqual(out.inventory.slice(0, 5), own.inventory);
	assert.deepEqual(out.inventory.slice(5).map(e => [e.ref, e.container ?? null]), [["dagger|tst", null], ["test backpack|tst", null], ["pouch|tst", null]]);
});

const packed = () => validateCharacter({
	...withInventory([
		entry("a", {ref: "longsword|tst", container: "p"}), // before its bag in the list
		entry("p", {ref: "test backpack|tst"}),
		entry("h", {ref: "test sack of holding|tst"}),
		entry("c", {ref: "dagger|tst", container: "h"}),
		custom("s", "Saddlebags", {bag: true}),
		custom("r", "Rock", {container: "s"}, 3),
		entry("l", {ref: "shield|tst"}),
	]),
	species: {key: "testling|tst"},
	levels: [{class: "fighter|tst", hp: null}],
});

const actorOf = char => JSON.parse(JSON.stringify(exportFoundryActor(char, evaluate(char, idx), idx)));
const nameOf = e => e.custom?.name || e.ref;
const layout = inventory => inventory.map(e => [nameOf(e), e.container ? nameOf(inventory.find(x => x.id === e.container)) : null, e.bag === true]);

test("Foundry export: bags are containers and their contents point to them", () => {
	const actor = actorOf(packed());
	const item = name => actor.items.find(i => i.name === name);
	assert.equal(item("Test Backpack").type, "container");
	assert.equal(item("Saddlebags").type, "container");
	assert.deepEqual(item("Test Backpack").system.capacity.weight, {value: 30, units: "lb"});
	assert.ok(item("Test Sack of Holding").system.properties.includes("weightlessContents"));
	assert.ok(!item("Test Backpack").system.properties.includes("weightlessContents"));
	assert.equal(item("Longsword").system.container, item("Test Backpack")._id);
	assert.equal(item("Dagger").system.container, item("Test Sack of Holding")._id);
	assert.equal(item("Rock").system.container, item("Saddlebags")._id);
	assert.equal(item("Shield").system.container ?? null, null);
});

test("Foundry round trip keeps the bags", () => {
	const c = packed();
	const {char} = importFoundryActor(actorOf(c), idx);
	assert.deepEqual(layout(char.inventory), layout(c.inventory));
});

test("Foundry import: containers of another actor, with one level only and without bad references", () => {
	const raw = (_id, name, type, container) => ({_id, name, type, system: {quantity: 1, ...(container === undefined ? {} : {container})}});
	const base = actorOf(packed());
	const {char} = importFoundryActor({...base, flags: {}, items: [
		raw("out", "Odd Trunk", "container", null),
		raw("in", "Odd Purse", "backpack", "out"),
		raw("coin", "Odd Coin", "loot", "in"),
		raw("data", "Test Backpack", "container", "out"),
		raw("lost", "Odd Cup", "loot", "nowhere"),
		raw("bad", "Odd Fork", "loot", {toString: "x"}),
		raw("notbag", "Odd Spoon", "loot", "lost"),
	]}, idx);
	assert.deepEqual(layout(char.inventory), [
		["Odd Trunk", null, true],
		["Odd Purse", null, true],
		["Odd Coin", "Odd Purse", false],
		["test backpack|tst", null, false],
		["Odd Cup", null, false],
		["Odd Fork", null, false],
		["Odd Spoon", null, false],
	]);
});

test("a vessel for liquids is no bag, whatever capacity the data gives it", () => {
	const thing = name => ({name, containerCapacity: {volume: [1]}});
	for (const name of ["Barrel", "Bucket", "Flask", "Glass Bottle", "Iron Pot", "Jug", "Vial", "Waterskin"]) assert.equal(isContainerItem(thing(name)), false, name);
	for (const name of ["Backpack", "Basket", "Chest", "Pouch", "Quiver", "Sack", "Bag of Holding"]) assert.equal(isContainerItem(thing(name)), true, name);
	assert.equal(isContainerItem({name: "Flask"}), false);
	// A bag that was marked by hand or came from the treasury stays a bag.
	assert.equal(isBag({bag: true}, thing("Flask")), true);
});

