import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {walletCp, pay, receive, priceOf, formatCp, buy, giveBack, forSale} from "../../shared/engine/shop.js";
import {replaceStartingEquipment} from "../../shared/engine/equipment.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const coins = c => ({cp: 0, sp: 0, ep: 0, gp: 0, pp: 0, ...c});
const rich = c => ({...newCharacter({ruleset: "2024", name: "Buyer"}), currency: coins(c)});

test("shop: sums are in copper pieces", () => {
	assert.equal(walletCp(coins({cp: 3, sp: 2, ep: 1, gp: 4, pp: 1})), 1473);
	assert.equal(walletCp(null), 0);
	assert.equal(priceOf({value: 1500}), 1500);
	for (const item of [{}, {value: 0}, {value: -5}, {value: "10"}, {value: NaN}, null]) assert.equal(priceOf(item), null);
	assert.equal(formatCp(1473), "14 gp 7 sp 3 cp");
	assert.equal(formatCp(0), "0 gp");
});

test("shop: paying keeps the amount exact, and gold, silver and copper pay as at a counter", () => {
	// A price that the gold covers leaves the other coins alone.
	assert.deepEqual(pay(coins({cp: 7, sp: 14, ep: 2, gp: 136, pp: 3}), 1500), coins({cp: 7, sp: 14, ep: 2, gp: 121, pp: 3}));
	// Without enough gold, silver and copper help out before electrum and platinum.
	assert.deepEqual(pay(coins({gp: 1, sp: 9, cp: 10, ep: 2, pp: 1}), 200), coins({ep: 2, pp: 1}));
	assert.deepEqual(pay(coins({gp: 3, pp: 2}), 1500), coins({gp: 8}), "platinum is changed into gold");
	assert.deepEqual(pay(coins({gp: 10, cp: 7}), 5), coins({gp: 10, cp: 2}));
	assert.deepEqual(pay(coins({gp: 10}), 20), coins({gp: 9, sp: 8}), "a larger coin is changed");
	assert.deepEqual(pay(coins({pp: 2}), 1), coins({pp: 1, gp: 9, sp: 9, cp: 9}));
	assert.deepEqual(pay(coins({ep: 1}), 1), coins({sp: 4, cp: 9}));
	assert.equal(pay(coins({gp: 1}), 101), null, "not enough");
	assert.deepEqual(pay(coins({gp: 1}), 0), coins({gp: 1}));
	// Every payment takes exactly the price, for many mixes of coins.
	for (let i = 0; i < 400; ++i) {
		const wallet = coins({cp: i % 7, sp: i % 11, ep: i % 3, gp: i % 13, pp: i % 2});
		const price = (i * 37) % (walletCp(wallet) + 1);
		const left = pay(wallet, price);
		assert.equal(walletCp(left), walletCp(wallet) - price, `${JSON.stringify(wallet)} pays ${price}`);
		assert.ok(Object.values(left).every(n => Number.isInteger(n) && n >= 0));
	}
	assert.deepEqual(receive(coins({gp: 1}), 1234), coins({gp: 13, sp: 3, cp: 4}));
});

test("shop: buying adds the item and takes the money, returning gives both back", () => {
	const start = rich({gp: 40});
	const first = buy(start, "longsword|tst", 1500);
	assert.deepEqual(first.char.inventory.map(e => [e.ref, e.qty, e.equipped]), [["longsword|tst", 1, false]]);
	assert.equal(walletCp(first.char.currency), 2500);
	const second = buy(first.char, "longsword|tst", 1500, {entryId: first.entryId});
	assert.equal(second.entryId, first.entryId);
	assert.deepEqual(second.char.inventory.map(e => e.qty), [2]);
	assert.equal(buy(second.char, "longsword|tst", 1500, {entryId: first.entryId}), null, "10 gp are not enough");
	assert.equal(start.inventory.length, 0, "the given character stays as it was");
	const back = giveBack(second.char, first.entryId, 1500);
	assert.deepEqual(back.inventory.map(e => e.qty), [1]);
	const empty = giveBack(back, first.entryId, 1500);
	assert.deepEqual(empty.inventory, []);
	assert.equal(walletCp(empty.currency), 4000);
	assert.equal(giveBack(empty, first.entryId, 1500), null, "what is gone cannot be returned");
	validateCharacter(second.char);
});

test("shop: a purchase never joins an entry that was there before", () => {
	const had = {...rich({gp: 40}), inventory: [{id: "own", ref: "longsword|tst", qty: 1, equipped: true}]};
	const out = buy(had, "longsword|tst", 1500);
	assert.equal(out.char.inventory.length, 2);
});

test("shop: only the goods of the ruleset are on sale, without treasure and later ages", () => {
	// As in the real data: many items of the 2024 books carry no edition mark.
	const known = new Set(["torch|xphb"]);
	const context = ruleset => ({ruleset, exists: uid => known.has(uid.toLowerCase()), yearOf: source => (source.startsWith("X") ? "2024" : "2014")});
	const oldTorch = {name: "Torch", source: "PHB", type: "G", value: 1, reprintedAs: ["Torch|XPHB"]};
	const newTorch = {name: "Torch", source: "XPHB", type: "G|XPHB", value: 1};
	assert.equal(forSale(oldTorch, context("2024")), false);
	assert.equal(forSale(newTorch, context("2024")), true);
	assert.equal(forSale(oldTorch, context("2014")), true);
	assert.equal(forSale(newTorch, context("2014")), false);
	assert.equal(forSale({name: "Gone", source: "PHB", value: 5, reprintedAs: ["Gone|NOPE"]}, context("2024")), true, "the new version is not in the data");
	assert.equal(forSale({name: "Old", source: "PHB", value: 5, edition: "classic"}, context("2024")), false);
	assert.equal(forSale({name: "New", source: "TST", value: 5, edition: "one"}, context("2014")), false);
	assert.equal(forSale({name: "Free", source: "XPHB"}, context("2024")), false, "no price");
	for (const type of ["$", "$A|DMG", "$G|XDMG", "$C"]) assert.equal(forSale({name: "Gem", source: "XDMG", type, value: 500}, context("2024")), false, type);
	for (const age of ["renaissance", "modern", "futuristic"]) assert.equal(forSale({name: "Gun", source: "XDMG", age, value: 500}, context("2024")), false, age);
});

const KIT = [{a: [{item: "longsword|tst"}, {value: 500}], b: [{value: 9000}]}];

test("starting equipment: a second time replaces the first one", () => {
	const parts = option => [[KIT, {lines: {0: option}, picks: {}}]];
	const first = replaceStartingEquipment(rich({gp: 2}), idx, parts(0));
	assert.equal(first.error, undefined);
	assert.equal(first.char.inventory.length, 1);
	assert.equal(walletCp(first.char.currency), 700);
	const again = replaceStartingEquipment(first.char, idx, parts(0));
	assert.equal(again.char.inventory.length, 1, "no second sword");
	assert.equal(walletCp(again.char.currency), 700, "no second money");
	const other = replaceStartingEquipment(again.char, idx, parts(1));
	assert.deepEqual(other.char.inventory, []);
	assert.equal(walletCp(other.char.currency), 9200);
	assert.deepEqual(validateCharacter(other.char).startingGear, {ids: [], cp: 9000});
	assert.deepEqual(validateCharacter(first.char).startingGear, first.char.startingGear);
});

test("starting equipment: own and bought things stay, and spent starting money blocks a replacement", () => {
	const parts = option => [[KIT, {lines: {0: option}, picks: {}}]];
	const gold = replaceStartingEquipment(rich({}), idx, parts(1)).char;
	const shopped = buy(gold, "chain mail|tst", 7500).char;
	assert.deepEqual(replaceStartingEquipment(shopped, idx, parts(0)), {error: "spent"});
	const afforded = replaceStartingEquipment({...shopped, currency: coins({gp: 100})}, idx, parts(0));
	assert.deepEqual(afforded.char.inventory.map(e => e.ref).sort(), ["chain mail|tst", "longsword|tst"]);
	assert.equal(walletCp(afforded.char.currency), 1500);
});

test("a character document: the record of the starting equipment is checked", () => {
	const base = rich({});
	assert.ok(!("startingGear" in validateCharacter(base)));
	assert.throws(() => validateCharacter({...base, startingGear: {ids: "x", cp: 1}}));
	assert.throws(() => validateCharacter({...base, startingGear: {ids: [], cp: -1}}));
});
