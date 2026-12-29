// Packs that unpack, own items, and own names, notes and weights of items of the data.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {hasPack, packParts, unpackClaimed, unpackEntry, unpackNew} from "../../shared/engine/packs.js";
import {repairItemRefs, replaceStartingEquipment} from "../../shared/engine/equipment.js";
import {editEntry, ownEntry, parseWeightText} from "../../shared/engine/own-items.js";
import {buy} from "../../shared/engine/shop.js";
import {creditEntry, creditItem, takeFromCharacter} from "../../shared/treasury.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {importFoundryActor} from "../../shared/foundry/import.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
	// A pack with a container, a bundle without one, and a magic item that lists its parts. This file has its own process.
	const pack = (name, packContents, extra = {}) => idx.items.set(`${name.toLowerCase()}|tst`, {name, source: "TST", type: "G|TST", rarity: "none", weight: 12, packContents, ...extra});
	pack("Test Pack", ["test backpack|tst", {item: "dagger|tst", quantity: 3}, {special: "ten feet of string"}, "no such thing|tst"]);
	pack("Test Bundle", [{item: "dagger|tst", quantity: 20}]);
	pack("Test Marbles", [{item: "dagger|tst", quantity: 1000}], {atomicPackContents: true});
	pack("Test Deck", ["dagger|tst"], {rarity: "legendary"});
	pack("Test Quiver Load", [{item: "dagger|tst", quantity: 20}], {type: "A|TST"});
});

let n = 0;
const makeId = () => `n${++n}`;
const hero = (inventory, extra = {}) => ({...newCharacter({ruleset: "2024", name: "Packer"}), levels: [{class: "fighter|tst", hp: null}], abilities: {method: "manual", base: {str: 14, dex: 12, con: 12, int: 10, wis: 10, cha: 10}}, inventory, ...extra});
const places = inventory => inventory.map(e => [e.ref || e.custom?.name, e.qty, e.container || ""]);

test("the parts of a pack are items of the data, or names for the rest", () => {
	assert.deepEqual(packParts(idx, idx.items.get("test pack|tst")), [{ref: "test backpack|tst", qty: 1}, {ref: "dagger|tst", qty: 3}, {name: "Ten feet of string", qty: 1}, {name: "No such thing", qty: 1}]);
	assert.equal(packParts(idx, idx.items.get("test deck|tst")), null, "a magic item stays whole");
	assert.equal(packParts(idx, idx.items.get("test backpack|tst")), null);
	assert.equal(packParts(idx, null), null);
});

test("the contents of a pack come one by one, where the pack was, and its container stays empty", () => {
	n = 0;
	const char = hero([{id: "a", ref: "dagger|tst", qty: 1}, {id: "p", ref: "test pack|tst", qty: 1, notes: "from the start"}, {id: "z", ref: "shield|tst", qty: 1}], {startingGear: {ids: ["p"], cp: 0}});
	const out = unpackEntry(char, idx, "p", makeId);
	assert.deepEqual(places(out.inventory), [["dagger|tst", 1, ""], ["test backpack|tst", 1, ""], ["dagger|tst", 3, ""], ["Ten feet of string", 1, ""], ["No such thing", 1, ""], ["shield|tst", 1, ""]]);
	assert.equal(out.inventory[1].notes, "from the start");
	// The builder takes the contents back too, when it replaces the starting equipment.
	assert.deepEqual(out.startingGear.ids, ["p", "n1", "n2", "n3", "n4"]);
	const sheet = evaluate(validateCharacter(out), idx).sheet;
	assert.equal(sheet.inventory[1].bag, true);
	assert.equal(char.inventory.length, 3, "the old character stays as it was");
	// In a bag, the contents stay in this bag. A bag never goes into a bag.
	const inside = unpackEntry(hero([{id: "b", ref: "test backpack|tst", qty: 1}, {id: "p", ref: "test pack|tst", qty: 1, container: "b"}]), idx, "p", makeId);
	assert.deepEqual(places(inside.inventory).map(r => r[2]), ["", "", "b", "b", "b"]);
});

test("new equipment comes unpacked: packs and bundles, but not a bag that the data marks as one thing", () => {
	n = 0;
	const fresh = ref => unpackNew([{id: "p", ref, qty: 1}], idx, 500, makeId).map(e => [e.ref || e.custom.name, e.qty]);
	assert.deepEqual(fresh("test pack|tst"), [["test backpack|tst", 1], ["dagger|tst", 3], ["Ten feet of string", 1], ["No such thing", 1]]);
	assert.deepEqual(fresh("test quiver load|tst"), [["dagger|tst", 20]]);
	assert.deepEqual(fresh("test bundle|tst"), [["dagger|tst", 20]]);
	assert.deepEqual(fresh("test marbles|tst"), [["test marbles|tst", 1]]);
	assert.equal(evaluate(hero([{id: "m", ref: "test marbles|tst", qty: 1}]), idx).sheet.inventory[0].packSize, 0);
	assert.deepEqual(unpackNew([{id: "p", ref: "test pack|tst", qty: 1}], idx, 3, makeId).map(e => e.id), ["p"], "no room for the contents");
	assert.deepEqual(unpackNew([{id: "p", ref: "test pack|tst", qty: 2}], idx, 500, makeId).filter(e => e.ref === "dagger|tst").map(e => e.qty), [6]);
});

test("a claimed pack comes unpacked, and the packs that were there stay whole", () => {
	const whole = char => char.inventory.filter(e => e.ref === "test pack|tst").map(e => [e.id, e.qty]);
	const pack = {name: "Test Pack", key: "test pack|tst", qty: 2, note: null};
	const claim = (before, entry) => unpackClaimed(before, creditEntry(before, entry, entry.qty, makeId), idx);
	// The claim joins the loose stack. The pack in the bag and the one with a name are not touched.
	const before = hero([{id: "loose", ref: "test pack|tst", qty: 1}, {id: "bag", ref: "test backpack|tst", qty: 1}, {id: "inside", ref: "test pack|tst", qty: 1, container: "bag"}, {id: "named", ref: "test pack|tst", qty: 1, name: "Mine"}]);
	const after = claim(before, pack);
	assert.deepEqual(whole(after), [["loose", 1], ["inside", 1], ["named", 1]]);
	assert.equal(after.inventory.find(e => e.custom?.name === "Ten feet of string").qty ?? 1, 1);
	assert.equal(after.inventory.filter(e => e.ref === "dagger|tst").reduce((sum, e) => sum + e.qty, 0), 6);
	validateCharacter(after);
	// A pack in a claimed bag.
	const sack = {name: "Sack", qty: 1, note: null, contents: [{...pack, qty: 1}]};
	const taken = claim(hero([]), sack);
	assert.deepEqual(whole(taken), []);
	assert.ok(taken.inventory.some(e => e.ref === "dagger|tst" && e.container));
	assert.deepEqual([pack, sack, {name: "Rock", qty: 1}, {name: "Dagger", key: "dagger|tst", qty: 1}].map(e => hasPack(idx, e)), [true, true, false, false]);
	const same = hero([{id: "a", ref: "test pack|tst", qty: 1}]);
	assert.equal(unpackClaimed(same, same, idx), same);
});

test("starting equipment: a pack comes as single items, a free text has a capital letter, and a second time replaces all of it", () => {
	const lines = [{_: ["test pack|tst", {special: "oiled leather wading boots"}]}];
	const own = hero([{id: "mine", ref: "dagger|tst", qty: 1}]);
	const first = replaceStartingEquipment(own, idx, [[lines, {lines: {}, picks: {}}]]).char;
	assert.deepEqual(places(first.inventory), [["dagger|tst", 1, ""], ["test backpack|tst", 1, ""], ["dagger|tst", 3, ""], ["Ten feet of string", 1, ""], ["No such thing", 1, ""], ["Oiled leather wading boots", 1, ""]]);
	assert.deepEqual(first.startingGear.ids, first.inventory.slice(1).map(e => e.id));
	assert.deepEqual(places(replaceStartingEquipment(first, idx, [[lines, {lines: {}, picks: {}}]]).char.inventory), places(first.inventory));
	assert.deepEqual(replaceStartingEquipment(first, idx, []).char.inventory, own.inventory);
	// A character from an older version. The name that a player typed stays.
	const old = hero([{id: "s", custom: {name: "oiled leather wading boots", description: null}, qty: 1}, {id: "t", custom: {name: "my hat", description: null}, qty: 1}], {startingGear: {ids: ["s"], cp: 0}});
	const fixed = repairItemRefs(old, idx);
	assert.deepEqual(fixed.inventory.map(e => e.custom.name), ["Oiled leather wading boots", "my hat"]);
	assert.equal(repairItemRefs(fixed, idx), fixed);
});

test("one of two packs unpacks, and a bundle joins the stack beside it", () => {
	const two = unpackEntry(hero([{id: "p", ref: "test pack|tst", qty: 2}]), idx, "p", makeId);
	assert.deepEqual(places(two.inventory).slice(0, 2).map(r => [r[0], r[1]]), [["test pack|tst", 1], ["test backpack|tst", 1]]);
	const bundle = unpackEntry(hero([{id: "s", ref: "dagger|tst", qty: 2}, {id: "p", ref: "test bundle|tst", qty: 1}]), idx, "p", makeId);
	assert.deepEqual(places(bundle.inventory), [["dagger|tst", 22, ""]]);
	// A stack with an own name, a note or spent charges keeps to itself.
	const named = unpackEntry(hero([{id: "s", ref: "dagger|tst", qty: 2, name: "Heirloom"}, {id: "p", ref: "test bundle|tst", qty: 1}]), idx, "p", makeId);
	assert.deepEqual(named.inventory.map(e => e.qty), [2, 20]);
	assert.equal(unpackEntry(hero([{id: "a", ref: "dagger|tst", qty: 1}]), idx, "a", makeId), null);
	const full = hero([...Array.from({length: 499}, (_, i) => ({id: `x${i}`, ref: "shield|tst", qty: 1})), {id: "p", ref: "test pack|tst", qty: 1}]);
	assert.equal(unpackEntry(full, idx, "p", makeId), null, "more than 500 entries");
});

test("a typed weight takes a comma, and nothing but a number", () => {
	assert.deepEqual(["0,5", "12", ".25", "", "  "].map(t => parseWeightText(t)?.value), [0.5, 12, 0.25, null, null]);
	for (const bad of ["-1", "1e3", "a", "10000", "1.2.3"]) assert.equal(parseWeightText(bad), null, bad);
});

test("an own item and the own changes of a data item pass the check, and the rules keep the data", () => {
	const mine = ownEntry({name: " Lucky coin ", text: "From a friend.", weight: 0.25, qty: 2}, "own");
	const sword = editEntry({id: "w", ref: "longsword|tst", qty: 1, equipped: true}, {name: "Grandma's blade", text: "Sharp.", weight: 4.5});
	const char = validateCharacter(hero([mine, sword]));
	assert.deepEqual(char.inventory[0].custom, {name: "Lucky coin", description: "From a friend.", weight: 0.25});
	assert.deepEqual([char.inventory[1].name, char.inventory[1].weight, char.inventory[1].notes], ["Grandma's blade", 4.5, "Sharp."]);
	const sheet = evaluate(char, idx).sheet;
	assert.deepEqual(sheet.inventory.map(i => [i.name, i.dataName, i.weight, i.note]), [["Lucky coin", null, 0.25, null], ["Grandma's blade", "Longsword", 4.5, "Sharp."]]);
	assert.equal(sheet.carry.weight, 5, "two coins and the own weight of the sword");
	const attack = sheet.attacks.find(a => a.id === "w");
	assert.deepEqual([attack.name, attack.proficient, attack.damage.startsWith("1d8")], ["Grandma's blade", true, true]);
	// Empty fields give back what the data has.
	const back = editEntry(sword, {name: " ", text: "", weight: null});
	assert.deepEqual(back, {id: "w", ref: "longsword|tst", qty: 1, equipped: true, notes: null});
	assert.deepEqual(validateCharacter(hero([{id: "w", ref: "longsword|tst", qty: 1}])).inventory[0].weight, undefined);
	assert.throws(() => validateCharacter(hero([{id: "w", ref: "longsword|tst", qty: 1, weight: -1}])));
});

test("own names and weights go through the treasury, the shop and a Foundry file", () => {
	const sword = {id: "w", ref: "longsword|tst", qty: 1, name: "Grandma's blade", weight: 4.5, notes: "Sharp."};
	const given = takeFromCharacter(hero([sword]), {entryId: "w", qty: 1}, {makeId, nameOf: e => e.name});
	assert.deepEqual([given.entry.name, given.entry.renamed, given.entry.ownWeight], ["Grandma's blade", true, 4.5]);
	const claimed = creditItem(hero([{id: "o", ref: "longsword|tst", qty: 1}]), given.entry, 1, "c");
	assert.deepEqual(claimed.inventory.map(e => [e.id, e.qty, e.name, e.weight, e.notes]), [["o", 1, undefined, undefined, undefined], ["c", 1, "Grandma's blade", 4.5, "Sharp."]]);
	// A fresh sword does not join the renamed one, and neither does a bought one.
	const fresh = creditItem(hero([sword]), {id: "t", key: "longsword|tst", name: "Longsword", qty: 1, note: null}, 1, "f");
	assert.equal(fresh.inventory.length, 2);
	assert.equal(buy({...hero([sword]), currency: {cp: 0, sp: 0, ep: 0, gp: 100, pp: 0}}, "longsword|tst", 1500, {entryId: "w"}).char.inventory.length, 2);

	const char = validateCharacter(hero([sword]));
	const actor = JSON.parse(JSON.stringify(exportFoundryActor(char, evaluate(char, idx), idx)));
	const weapon = actor.items.find(i => i.type === "weapon");
	assert.deepEqual([weapon.name, weapon.system.weight.value, weapon.system.description.value.includes("Sharp.")], ["Grandma's blade", 4.5, true]);
	const again = importFoundryActor(actor, idx).char;
	const entry = again.inventory.find(e => e.ref === "longsword|tst");
	assert.deepEqual([entry.name, entry.weight, entry.notes], ["Grandma's blade", 4.5, "Sharp."]);
});

test("a pack with the quantity 0 has nothing to unpack", () => {
	const size = qty => evaluate(hero([{id: "p", ref: "test pack|tst", qty}]), idx).sheet.inventory[0].packSize;
	assert.deepEqual([size(1), size(0)], [4, 0]);
	assert.equal(unpackEntry(hero([{id: "p", ref: "test pack|tst", qty: 0}]), idx, "p", makeId), null);
});

test("the size changes what a character can carry", () => {
	const own = size => ({...idx, races: new Map(idx.races).set("sizeling|hb", {name: "Sizeling", source: "HB", edition: "one", size: [size], speed: 30, entries: []})});
	const capacity = size => evaluate(hero([], {species: {key: "sizeling|hb"}}), own(size)).sheet.carry.capacity;
	assert.deepEqual(["T", "S", "M", "L", "H"].map(capacity), [105, 210, 210, 420, 840]);
});
