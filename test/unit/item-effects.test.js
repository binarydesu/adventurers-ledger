// What the active items change on the sheet: ability scores, speeds and the initiative.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";

let idx, dir;
before(async () => {
	({idx, dir} = await fixtureIndex());
});

/** The sheet of a level 1 fighter who wears these items. `char` has more fields of the character, and `entry` of each item. */
function sheetWith (items, {char = {}, entry = {}, index = idx} = {}) {
	const own = items.map((item, i) => ({name: `Item ${i}`, source: "HB", rarity: "rare", entries: ["Test."], ...item}));
	const map = new Map(index.items);
	for (const item of own) map.set(`${item.name}|${item.source}`.toLowerCase(), item);
	return evaluate({
		...newCharacter({ruleset: "2024", name: "Items"}), species: {key: "testling|tst"}, levels: [{class: "fighter|tst", hp: null}],
		inventory: own.map((item, i) => ({id: `i${i}`, ref: `${item.name}|${item.source}`.toLowerCase(), qty: 1, equipped: true, attuned: true, ...entry})),
		...char,
	}, {...index, items: map}).sheet;
}

/* Ability scores */

const strong = str => ({abilities: {base: {str, dex: 10, con: 10, int: 10, wis: 10, cha: 10}}});
const strOf = (str, items, char = {}) => sheetWith(items, {char: {...strong(str), ...char}}).scores.str;
const FIXED = {ability: {static: {str: 21}}};
const bonusItem = (n, ...entries) => ({ability: {str: n}, entries: entries.length ? entries : ["Test."]});
const TO_20 = "Your Strength score increases by 2, to a maximum of 20, while you wear this ring.";

test("a fixed score and a bonus give the same score in every order", () => {
	assert.equal(strOf(18, [FIXED, bonusItem(2)]), 21);
	assert.equal(strOf(18, [bonusItem(2), FIXED]), 21);
	assert.equal(strOf(18, [FIXED, {ability: {static: {str: 19}}}]), 21, "the highest fixed score");
	assert.equal(strOf(20, [FIXED, bonusItem(2)]), 22, "a fixed score never lowers a higher one");
});

test("a bonus stops at the maximum that the text of the item names, and never lowers a score", () => {
	assert.equal(strOf(17, [bonusItem(2, TO_20)]), 19);
	assert.equal(strOf(19, [bonusItem(2, TO_20)]), 20);
	assert.equal(strOf(20, [bonusItem(2, TO_20)]), 20);
	const effect = {effects: [{id: "e", name: "Might", changes: [{target: "ability.str", value: 4}]}], state: {activeEffects: ["e"]}};
	assert.equal(strOf(20, [bonusItem(2, TO_20)], effect), 24, "a score that is higher already");
	assert.equal(strOf(19, [bonusItem(4, "While wearing this belt, your {@b Strength} increases by 4, to a maximum of 22.")]), 22);
	assert.equal(strOf(20, [bonusItem(2, "You gain these benefits:", {type: "list", items: ["You feel fine.", {type: "item", name: "Might", entry: TO_20}]})]), 20, "in a list");
});

test("bonuses with different maximums give the same score in every order", () => {
	for (const [items, want] of [[[bonusItem(2, TO_20), bonusItem(2)], 22], [[bonusItem(2, TO_20), bonusItem(2, TO_20.replace("20", "24"))], 22], [[bonusItem(2, TO_20), bonusItem(-2)], 19]]) {
		assert.equal(strOf(19, items), want);
		assert.equal(strOf(19, [...items].reverse()), want);
	}
});

test("a bonus without a known maximum counts in full", () => {
	for (const text of [
		"Test.", "Your Strength score increases by 2.", "Your Dexterity score increases by 2, to a maximum of 20.", "Your Strength score increases by 1, to a maximum of 20.",
		"Your Strength score increases by 2, as does your maximum for that score.", "Each ally's Strength score increases by 2, to a maximum of 20.",
	]) assert.equal(strOf(20, [bonusItem(2, text)]), 22, text);
});

test("the data build keeps the text with the maximum, also for a magic variant", async () => {
	const brew = {
		_meta: {sources: [{json: "HB"}], edition: "one"},
		item: [{name: "Might Ring", source: "HB", rarity: "rare", reqAttune: true, ability: {str: 2}, entries: [TO_20]}],
		magicvariant: [{name: "Mighty Weapon", source: "HB", type: "GV|HB", requires: [{weapon: true}], inherits: {namePrefix: "Mighty ", source: "HB", rarity: "rare", ability: {str: 2}, entries: [TO_20]}}],
	};
	const built = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [{id: "b1", name: "Brew", data: brew}], () => {})).json));
	const score = entry => evaluate({...newCharacter({ruleset: "2024"}), ...strong(19), levels: [{class: "fighter|tst"}], inventory: [{id: "a", qty: 1, equipped: true, attuned: true, ...entry}]}, built).sheet.scores.str;
	assert.equal(score({ref: "might ring|hb"}), 20);
	assert.equal(score({variant: "mighty weapon|hb", base: "dagger|tst"}), 20);
	assert.equal(score({ref: "might ring|hb", equipped: false}), 19);
});

test("a wrong type in the scores or in the text of an item never stops the sheet", () => {
	const odd = JSON.parse('{"toString": 1, "valueOf": 1}');
	for (const bad of [null, 7, "x", [], [null], {static: null}, {static: 5}, {static: {str: odd}}, {static: {str: "x"}}, {str: "2"}, {str: odd}]) assert.equal(strOf(12, [{ability: bad}]), 12, JSON.stringify(bad));
	for (const bad of [null, 7, "x", {}, [null, 7, {entries: 5}], odd]) assert.equal(strOf(20, [{ability: {str: 2}, entries: bad}]), 22, JSON.stringify(bad));
});
