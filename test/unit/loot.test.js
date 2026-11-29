import {test} from "node:test";
import assert from "node:assert/strict";
import {TreasuryError, TREASURY_LIMITS, newTreasury, treasuryView, parseEntry, creditEntry, takeEntry, countEntries} from "../../shared/treasury.js";
import {LOOT_LIMITS, parseDrop, releaseFromDrop, describeEntries} from "../../shared/loot.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";

const bad = (fn, re) => assert.throws(fn, e => e instanceof TreasuryError && (!re || re.test(e.message)));
let n = 0;
const newId = () => `id${String(++n).padStart(10, "0")}`;
const parse = input => parseDrop(input, {id: "drop00000001", version: 1, newId, isId: v => typeof v === "string" && /^[a-z0-9]{12}$/.test(v)});
const input = () => ({
	name: "  Goblin ambush ",
	coins: {gp: 25},
	entries: [
		{name: "Ruby", qty: 2},
		{name: "Pouch", contents: [{name: "Silver key", note: "opens the chest"}, {name: "Longsword", key: "Longsword|TST"}]},
	],
});

test("parseDrop checks the name, the coins and the entries, and gives every entry its own id", () => {
	const drop = parse(input());
	assert.equal(drop.name, "Goblin ambush");
	assert.deepEqual(drop.coins, {cp: 0, sp: 0, ep: 0, gp: 25, pp: 0});
	assert.deepEqual(drop.entries.map(e => [e.name, e.qty, e.contents?.length]), [["Ruby", 2, undefined], ["Pouch", 1, 2]]);
	assert.equal(drop.entries[1].contents[1].key, "longsword|tst");
	const ids = [...drop.entries, ...drop.entries[1].contents].map(e => e.id);
	assert.equal(new Set(ids).size, 4);
	// A drop without coins and entries is a draft, and an empty bag is a bag.
	assert.deepEqual(parse({name: "Draft"}).coins, {cp: 0, sp: 0, ep: 0, gp: 0, pp: 0});
	assert.deepEqual(parse({name: "Draft", coins: {gp: 0}, entries: [{name: "Sack", contents: []}]}).entries[0].contents, []);
	// Known ids stay. A second use of an id gets a new one.
	const again = parse({name: "x", entries: [{...drop.entries[0]}, {...drop.entries[0]}]});
	assert.equal(again.entries[0].id, drop.entries[0].id);
	assert.notEqual(again.entries[1].id, drop.entries[0].id);
});

test("parseDrop refuses bad input", () => {
	bad(() => parse(null), /object/);
	bad(() => parse({name: ""}), /name/);
	bad(() => parse({name: "x", coins: {gp: -1}}), /between/);
	bad(() => parse({name: "x", coins: {xp: 1}}), /unknown coin/);
	bad(() => parse({name: "x", entries: "all"}), /entries/);
	bad(() => parse({name: "x", entries: [null]}), /object/);
	bad(() => parse({name: "x", entries: [{name: "Bag", qty: 2, contents: []}]}), /one bag/);
	bad(() => parse({name: "x", entries: [{name: "Bag", contents: [{name: "Inner", contents: []}]}]}), /bag in a bag/);
	bad(() => parse({name: "x", entries: [{name: "Bag", contents: "gold"}]}), /bag/);
	bad(() => parse({name: "x", entries: [{name: "Bag", contents: Array.from({length: TREASURY_LIMITS.bagContents + 1}, () => ({name: "a"}))}]}), /at most/);
	bad(() => parse({name: "x", entries: Array.from({length: LOOT_LIMITS.entries + 1}, () => ({name: "a"}))}), /at most/);
});

test("releaseFromDrop moves one entry, only the coins, or everything into the treasury", () => {
	const drop = parse(input());
	const treasury = newTreasury();
	const one = releaseFromDrop(treasury, drop, {entryId: drop.entries[1].id});
	assert.deepEqual(one.items.map(i => i.name), ["Pouch"]);
	assert.equal(one.items[0].contents.length, 2);
	assert.equal(one.coins.gp, 0);
	assert.deepEqual(one.drop.entries.map(e => e.name), ["Ruby"]);
	assert.equal(one.drop.coins.gp, 25);
	assert.equal(treasury.items.length, 0, "input is not changed");
	assert.equal(drop.entries.length, 2, "input is not changed");

	const coins = releaseFromDrop(treasury, drop, {coins: true});
	assert.equal(coins.coins.gp, 25);
	assert.deepEqual(coins.items, []);
	assert.equal(coins.drop.coins.gp, 0);

	const all = releaseFromDrop(treasury, drop, {});
	assert.equal(all.coins.gp, 25);
	assert.deepEqual(all.items.map(i => i.name), ["Ruby", "Pouch"]);
	assert.equal(all.drop, null, "an emptied drop goes away");
	assert.equal(describeEntries(all.released.entries), "2 x Ruby, Pouch (2 inside)");
});

test("releaseFromDrop refuses what it cannot do", () => {
	const drop = parse(input());
	bad(() => releaseFromDrop(newTreasury(), drop, {entryId: "nothere00000"}), /no longer/);
	bad(() => releaseFromDrop(newTreasury(), parse({name: "Draft"}), {}), /nothing/);
	bad(() => releaseFromDrop(newTreasury(), parse({name: "Draft"}), {coins: true}), /nothing/);
	const full = {...newTreasury(), items: Array.from({length: TREASURY_LIMITS.items}, () => ({id: newId(), name: "a", qty: 1, note: null, key: null}))};
	bad(() => releaseFromDrop(full, drop, {}), /treasury holds at most/);
	const bags = {...newTreasury(), items: Array.from({length: 8}, () => ({id: newId(), name: "Bag", qty: 1, note: null, key: null, contents: Array.from({length: 49}, () => ({id: newId(), name: "a", qty: 1, note: null, key: null}))}))};
	bad(() => releaseFromDrop(bags, drop, {}), /treasury holds at most/);
	assert.ok(describeEntries(Array.from({length: 50}, () => ({name: "A very long item name", qty: 3}))).length <= 200);
});

test("takeEntry takes an item, part of a stack, an item out of a bag, or a whole bag", () => {
	const items = releaseFromDrop(newTreasury(), parse(input()), {}).items;
	const [ruby, pouch] = items;
	const part = takeEntry(items, {itemId: ruby.id, qty: 1});
	assert.equal(part.items[0].qty, 1);
	assert.equal(ruby.qty, 2, "input is not changed");
	assert.deepEqual(takeEntry(items, {itemId: ruby.id, qty: 2}).items.map(i => i.name), ["Pouch"]);
	const fromBag = takeEntry(items, {itemId: pouch.contents[0].id, bagId: pouch.id, qty: 1});
	assert.equal(fromBag.taken.name, "Silver key");
	assert.deepEqual(fromBag.items[1].contents.map(i => i.name), ["Longsword"]);
	assert.equal(pouch.contents.length, 2, "input is not changed");
	assert.deepEqual(takeEntry(items, {itemId: pouch.id, qty: 1}).items.map(i => i.name), ["Ruby"]);
	bad(() => takeEntry(items, {itemId: ruby.id, qty: 3}), /Only 2/);
	bad(() => takeEntry(items, {itemId: pouch.contents[0].id, qty: 1}), /no longer/);
	bad(() => takeEntry(items, {itemId: ruby.id, bagId: pouch.id, qty: 1}), /no longer/);
	bad(() => takeEntry(items, {itemId: ruby.id, bagId: ruby.id, qty: 1}), /no longer/);
});

test("creditEntry gives a whole bag with its contents to a character", () => {
	const [, pouch] = releaseFromDrop(newTreasury(), parse(input()), {}).items;
	const char = newCharacter({ruleset: "2024", name: "Taker"});
	let i = 0;
	const next = creditEntry(char, pouch, 1, () => `entry-${++i}`);
	assert.deepEqual(next.inventory.map(e => e.ref || e.custom.name), ["Pouch", "Silver key", "longsword|tst"]);
	assert.equal(new Set(next.inventory.map(e => e.id)).size, 3);
	validateCharacter(next);
	assert.equal((char.inventory || []).length, 0, "input is not changed");
});

test("the treasury view copies bags, and entries count with their contents", () => {
	const items = releaseFromDrop(newTreasury(), parse(input()), {}).items;
	const treasury = {...newTreasury(), items};
	const view = treasuryView(treasury);
	view.items[1].contents.pop();
	assert.equal(treasury.items[1].contents.length, 2);
	assert.equal(countEntries(items), 4);
	// A stored or restored entry is checked in the same way as a new one.
	assert.equal(parseEntry(items[1], x => x.id).contents.length, 2);
});
