// "Equipped" stands only at items where it makes a difference (shared/engine/equip-use.js).
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {newCharacter, validateCharacter} from "../../shared/character.js";
import {canEquip} from "../../shared/engine/equip-use.js";
import {evaluate} from "../../shared/engine/evaluate.js";

const item = (name, more = {}) => ({name, source: "HB", type: "G", rarity: "none", entries: ["A plain thing."], ...more});

test("plain things, food, potions and ammunition have no such button", () => {
	for (const plain of [
		item("Lamp"), item("Rations", {type: "FD|XPHB"}), item("Robe", {entries: undefined}), {name: "Letter", custom: true},
		item("Potion", {type: "P", rarity: "common", entries: ["You regain {@dice 2d4 + 2} hit points when you drink it."]}), item("Arrow", {type: "A|XPHB"}),
	]) assert.equal(canEquip(plain), false, plain.name);
});

test("what counts in the hand or on the body has it, from any book", () => {
	for (const worn of [
		item("Sword", {type: "M", weapon: true, dmg1: "1d8"}), item("Plate", {type: "HA", armor: true, ac: 18}), item("Shield", {type: "S", ac: 2}),
		item("Cloak", {wondrous: true, rarity: "uncommon"}), item("Ring", {type: "RG", rarity: "rare", reqAttune: true}),
		item("Charm", {bonusAc: "+1"}), item("Boots", {resist: ["cold"]}), item("Own ring", {rules: {kind: "ring"}}),
		item("Goggles", {entries: ["While wearing these goggles, you have darkvision out to a range of 60 feet."]}),
		item("Flask of acid", {entries: ["As an action, you can splash the contents of this vial onto a creature within 5 feet of you."]}),
	]) assert.equal(canEquip(worn), true, worn.name);
});

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});
for (const ruleset of ["2014", "2024"]) {
	test(`an item that is equipped already keeps its button (${ruleset})`, () => {
		const own = (id, equipped) => ({id, custom: {name: "Lamp", description: null, weight: 1}, qty: 1, equipped});
		const char = {...newCharacter({ruleset, name: "A"}), inventory: [own("on", true), own("off", false)]};
		const rows = evaluate(validateCharacter(char), idx).sheet.inventory;
		assert.deepEqual(rows.map(r => r.canEquip), [true, false]);
	});
}
