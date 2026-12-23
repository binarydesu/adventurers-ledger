import {test} from "node:test";
import assert from "node:assert/strict";
import {
	COINS, TreasuryError, newTreasury, ensureTreasury, treasuryView, parseCoins, addCoins, negateCoins, parseNewItem, applyItemPatch,
	pushHistory, splitCoins, hasCoins, creditCoins, creditItem, creditEntry, takeFromCharacter,
} from "../../shared/treasury.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";

const bad = (fn, re) => assert.throws(fn, e => e instanceof TreasuryError && (!re || re.test(e.message)));

test("parseCoins accepts known coin types and whole numbers only", () => {
	assert.deepEqual(parseCoins({gp: 5, sp: 3}), {cp: 0, sp: 3, ep: 0, gp: 5, pp: 0});
	assert.deepEqual(parseCoins({gp: -5}, {signed: true}).gp, -5);
	bad(() => parseCoins({gp: -5}), /between/);
	bad(() => parseCoins({}), /at least one/);
	bad(() => parseCoins({gp: 0}), /at least one/);
	bad(() => parseCoins({gp: 1.5}), /whole/);
	bad(() => parseCoins({gp: "5"}), /whole/);
	bad(() => parseCoins({gp: Number.NaN}), /whole/);
	bad(() => parseCoins({gp: 1e9 + 1}), /between/);
	bad(() => parseCoins({gp: Number.MAX_SAFE_INTEGER + 2}), /whole/);
	bad(() => parseCoins({xp: 5}), /unknown coin/);
	bad(() => parseCoins({toString: 5}), /unknown coin/);
	bad(() => parseCoins({constructor: 5}), /unknown coin/);
	bad(() => parseCoins([5]), /object/);
	bad(() => parseCoins(null), /object/);
	bad(() => parseCoins("gp"), /object/);
});

test("addCoins refuses results below zero and above the limit", () => {
	const coins = {cp: 0, sp: 0, ep: 0, gp: 10, pp: 0};
	assert.equal(addCoins(coins, {gp: -4}).gp, 6);
	assert.equal(coins.gp, 10, "input is not changed");
	bad(() => addCoins(coins, {gp: -11}), /not enough gp/);
	bad(() => addCoins(coins, {gp: 1e9}), /too many gp/);
	assert.equal(addCoins(coins, negateCoins({gp: 10})).gp, 0);
});

test("parseNewItem validates name, quantity, note and key", () => {
	assert.deepEqual(parseNewItem({name: "  Ruby  ", qty: 2, note: "from the crypt", key: "Ruby|XPHB"}, "id1"), {id: "id1", name: "Ruby", qty: 2, note: "from the crypt", key: "ruby|xphb"});
	assert.deepEqual(parseNewItem({name: "Gem"}, "id2"), {id: "id2", name: "Gem", qty: 1, note: null, key: null});
	bad(() => parseNewItem({name: ""}, "x"), /name/);
	bad(() => parseNewItem({name: "   "}, "x"), /name/);
	bad(() => parseNewItem({name: "x".repeat(81)}, "x"), /name/);
	bad(() => parseNewItem({name: "a\u0000b"}, "x"), /invalid characters/);
	bad(() => parseNewItem({name: "a‮b"}, "x"), /invalid characters/);
	bad(() => parseNewItem({name: 5}, "x"), /name/);
	bad(() => parseNewItem({name: "a", qty: 0}, "x"), /quantity/);
	bad(() => parseNewItem({name: "a", qty: -1}, "x"), /quantity/);
	bad(() => parseNewItem({name: "a", qty: 100000}, "x"), /quantity/);
	bad(() => parseNewItem({name: "a", qty: 1.5}, "x"), /quantity/);
	bad(() => parseNewItem({name: "a", note: "n".repeat(501)}, "x"), /note/);
	bad(() => parseNewItem({name: "a", key: "<script>"}, "x"), /key/);
	bad(() => parseNewItem({name: "a", key: "k".repeat(201)}, "x"), /key/);
	bad(() => parseNewItem(null, "x"), /object/);
	assert.equal(parseNewItem({name: "a", note: "line\nbreak"}, "x").note, "line\nbreak");
});

test("applyItemPatch changes only the given fields", () => {
	const item = {id: "i", name: "Ruby", qty: 2, note: "n", key: "ruby|xphb"};
	assert.deepEqual(applyItemPatch(item, {qty: 5}), {...item, qty: 5});
	assert.equal(applyItemPatch(item, {note: null}).note, null);
	assert.equal(applyItemPatch(item, {key: null}).key, null);
	assert.equal(applyItemPatch(item, {id: "other"}).id, "i", "the id cannot change");
	bad(() => applyItemPatch(item, {qty: 0}), /quantity/);
});

test("pushHistory keeps the last 100 entries", () => {
	const t = newTreasury();
	for (let i = 0; i < 130; i++) pushHistory(t, {id: String(i)});
	assert.equal(t.history.length, 100);
	assert.equal(t.history[0].id, "30");
	assert.equal(t.history[99].id, "129");
});

test("splitCoins divides each coin type and keeps the rest", () => {
	const {share, rest} = splitCoins({cp: 7, sp: 0, ep: 1, gp: 100, pp: 5}, 3);
	assert.deepEqual(share, {cp: 2, sp: 0, ep: 0, gp: 33, pp: 1});
	assert.deepEqual(rest, {cp: 1, sp: 0, ep: 1, gp: 1, pp: 2});
	assert.equal(hasCoins(share), true);
	assert.equal(hasCoins(splitCoins({cp: 1, sp: 1, ep: 1, gp: 1, pp: 1}, 2).share), false);
});

test("creditCoins and creditItem change a copy and keep the document valid", () => {
	const char = validateCharacter(newCharacter({name: "Hero"}));
	const richer = creditCoins(char, {cp: 0, sp: 0, ep: 0, gp: 7, pp: 0});
	assert.equal(richer.currency.gp, 7);
	assert.equal(char.currency.gp, 0, "input is not changed");
	bad(() => creditCoins({...char, currency: {...char.currency, gp: 1e9}}, {gp: 1}), /cannot carry/);

	const ruby = {id: "t1", name: "Ruby", qty: 3, note: "shiny", key: "ruby|xphb"};
	const one = validateCharacter(creditItem(char, ruby, 2, "e1"));
	assert.deepEqual(one.inventory[0], {id: "e1", qty: 2, equipped: false, attuned: false, notes: "shiny", ref: "ruby|xphb"});
	const two = validateCharacter(creditItem(one, ruby, 1, "e2"));
	assert.equal(two.inventory.length, 1, "the same item joins the existing entry");
	assert.equal(two.inventory[0].qty, 3);

	// Another note, or none, makes another entry, so that no note gets lost and none covers another item.
	const plain = {...ruby, note: null};
	const notes = c => c.inventory.map(e => [e.qty, e.notes]);
	assert.deepEqual(notes(creditItem(one, plain, 1, "e2")), [[2, "shiny"], [1, null]]);
	const bare = creditItem(char, plain, 1, "e1");
	assert.deepEqual(notes(creditItem(bare, ruby, 1, "e2")), [[1, null], [1, "shiny"]]);
	assert.deepEqual(notes(creditItem(bare, plain, 1, "e2")), [[2, null]]);

	const odd = {id: "t2", name: "Odd stone", qty: 1, note: "hums", key: null};
	const withOdd = validateCharacter(creditItem(two, odd, 1, "e3"));
	assert.equal(withOdd.inventory[1].custom.name, "Odd stone");
	assert.equal(withOdd.inventory[1].custom.description, "hums");

	const full = {...char, inventory: Array.from({length: 500}, (_, i) => ({id: `x${i}`, custom: {name: "x"}, qty: 1, equipped: false, attuned: false, notes: null}))};
	bad(() => creditItem(full, odd, 1, "e4"), /full/);
	const capped = {...char, inventory: [{id: "a", ref: "ruby|xphb", qty: 99999, equipped: false, attuned: false, notes: "shiny"}]};
	bad(() => creditItem(capped, ruby, 1, "e5"), /that many/);
});

test("ensureTreasury and treasuryView", () => {
	const party = {};
	const t = ensureTreasury(party);
	assert.equal(ensureTreasury(party), t);
	assert.deepEqual(Object.keys(treasuryView(t)).sort(), ["coins", "history", "items", "version"]);
	assert.deepEqual(COINS, ["cp", "sp", "ep", "gp", "pp"]);
	const stored = {treasury: "junk"};
	assert.equal(ensureTreasury(stored).version, 1, "a damaged value is replaced");
});

// --- A player gives an own item to the party
const giver = inventory => ({...newCharacter({name: "Giver"}), inventory});
const own = (id, extra) => ({id, qty: 1, equipped: false, attuned: false, notes: null, ...extra});
const counter = () => {
	let n = 0;
	return () => `given${String(++n).padStart(7, "0")}`;
};
const nameOf = e => e.custom?.name || e.ref || `${e.variant} on ${e.base}`;
const give = (char, entryId, qty) => takeFromCharacter(char, {entryId, qty}, {makeId: counter(), nameOf});

test("takeFromCharacter: a part of a stack stays, the whole stack leaves, and the input stays", () => {
	const char = giver([own("a", {ref: "torch|tst", qty: 5, equipped: true, notes: "dry"})]);
	const part = give(char, "a", 2);
	assert.deepEqual(part.entry, {id: "given0000001", name: "torch|tst", qty: 2, note: "dry", key: "torch|tst"});
	assert.equal(part.char.inventory[0].qty, 3);
	assert.deepEqual(give(char, "a", 5).char.inventory, []);
	assert.equal(char.inventory[0].qty, 5);
});

test("takeFromCharacter: a bag leaves with its contents; an empty stack inside stays with the character", () => {
	const char = giver([
		own("bag", {ref: "backpack|tst"}),
		own("x", {ref: "torch|tst", qty: 3, container: "bag"}),
		own("y", {custom: {name: "Old Key", description: null, weight: 0}, container: "bag"}),
		own("z", {ref: "rope|tst", qty: 0, container: "bag"}),
		own("other", {ref: "dagger|tst"}),
	]);
	const out = give(char, "bag", 1);
	assert.equal(out.entry.key, "backpack|tst");
	assert.deepEqual(out.entry.contents.map(c => [c.name, c.qty]), [["torch|tst", 3], ["Old Key", 1]]);
	assert.deepEqual(out.char.inventory.map(e => [e.id, e.container ?? null]), [["z", null], ["other", null]]);
});

test("takeFromCharacter: a marked own bag stays a bag without contents", () => {
	const out = give(giver([own("s", {custom: {name: "Saddlebags", description: null, weight: 8}, bag: true})]), "s", 1);
	assert.deepEqual(out.entry.contents, []);
	assert.equal(out.entry.weight, 8);
});

test("a magic variant, an own item with weight and a spell scroll keep what makes them", () => {
	const char = giver([
		own("v", {variant: "+1 weapon|dmg", base: "longsword|tst"}),
		own("c", {custom: {name: "Heirloom", description: "From an aunt.", weight: 4}}),
		own("s", {ref: "spell scroll|tst", spell: "fireball|tst", qty: 2}),
	]);
	const claimed = [];
	for (const [id, qty] of [["v", 1], ["c", 1], ["s", 1]]) {
		const {entry} = give(char, id, qty);
		claimed.push(creditEntry(giver([]), entry, entry.qty, counter()).inventory[0]);
	}
	assert.deepEqual([claimed[0].variant, claimed[0].base, claimed[0].ref], ["+1 weapon|dmg", "longsword|tst", undefined]);
	assert.deepEqual(claimed[1].custom, {name: "Heirloom", description: "From an aunt.", weight: 4});
	assert.deepEqual([claimed[2].ref, claimed[2].spell, claimed[2].qty], ["spell scroll|tst", "fireball|tst", 1]);
	assert.equal(validateCharacter({...giver([]), inventory: claimed.map((e, i) => ({...e, id: `n${i}`}))}).inventory.length, 3);
});

test("takeFromCharacter refuses what it cannot move without loss", () => {
	const char = giver([
		own("a", {ref: "torch|tst", qty: 2}),
		own("bags", {ref: "pouch|tst", qty: 2}),
		own("in", {ref: "rope|tst", container: "bags"}),
		own("long", {custom: {name: "Book", description: "x".repeat(501), weight: 0}}),
	]);
	bad(() => give(char, "gone", 1), /not have this item/);
	bad(() => give(char, "a", 0), /whole number/);
	bad(() => give(char, "a", 1.5), /whole number/);
	bad(() => give(char, "a", 3), /only has 2/);
	bad(() => give(char, "bags", 1), /quantity of 1/);
	bad(() => give(char, "long", 1), /too long/);
});
