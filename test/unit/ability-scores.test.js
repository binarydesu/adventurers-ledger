// The collectors of the ability score increases and of the inventory, and the scores that come from them.
import {test} from "node:test";
import assert from "node:assert/strict";
import {AbilityScores} from "../../shared/engine/collect/ability-scores.js";
import {Increases} from "../../shared/engine/collect/increases.js";
import {readInventory} from "../../shared/engine/collect/inventory.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {baseCollectors} from "../helpers/collectors.mjs";

const idx = createIndex({item: [
	{name: "Belt", source: "HB", ability: {static: {str: 19}}, attachedSpells: ["spark|hb"], resist: ["Fire", {odd: 1}]},
	{name: "Manual", source: "HB", ability: {str: 2, dex: -1}, reqAttune: true},
]});
const base = {str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8};

function scoresOf (increases, more = {}) {
	const char = {abilities: {method: "manual", base}, ...more};
	const {rules} = baseCollectors(char, idx);
	return new AbilityScores({rules, increases, items: more.items || [], effects: more.effects || []});
}

test("an increase stops at 20 or at its own maximum, and it lowers no score", () => {
	const strength = (...parts) => scoresOf(parts.map(([amount, max]) => ({ability: "str", amount, max}))).current.str;
	assert.deepEqual([strength([2]), strength([6]), strength([6], [1, 22]), strength([9, 24], [2])], [17, 20, 21, 24]);
});

test("bonuses of items count before a fixed score, in any order of the inventory", () => {
	const [belt, manual] = idx.items.values();
	for (const items of [[belt, manual], [manual, belt]]) assert.deepEqual([scoresOf([], {items}).current.str, scoresOf([], {items}).current.dex], [19, 13]);
});

test("the scores before a feat have only the increases that came first, and no effect", () => {
	const at = charLevel => ({type: "class", charLevel});
	const increases = [{ability: "str", amount: 1, origin: at(4)}, {ability: "str", amount: 2, origin: at(4)}, {ability: "str", amount: 1, origin: at(8)}];
	const effects = [{changes: [{target: "ability.str", value: 4}]}];
	const scores = scoresOf(increases, {effects, items: [...idx.items.values()], customModifiers: [{target: "ability.str", value: 1}]});
	const feat = {origin: at(4), partsBefore: 1, partsAfter: 2};
	assert.deepEqual([scores.before(feat).str, scores.before(feat, {items: true}).str, scores.current.str], [17, 19, 26]);
	assert.equal(scores.before({...feat, origin: {type: "extra"}}), scores.current);
});

test("increases of the data are fixed numbers or a Choice, and a Choice with one result needs no Answer", () => {
	const collect = (ability, choices = {}) => {
		const collectors = baseCollectors({choices}, idx);
		const increases = new Increases(collectors);
		increases.add(ability, "gift", {type: "feat"});
		return [increases.all.map(p => [p.ability, p.amount, p.max]), collectors.decisions.choices.map(c => [c.id, c.missing])];
	};
	assert.deepEqual(collect([{str: 2, con: 1}]), [[["str", 2, undefined], ["con", 1, undefined]], []]);
	assert.deepEqual(collect([{choose: {from: ["int", "wis"]}, max: 30}], {"gift:ability": {wis: 1}}), [[["wis", 1, 30]], [["gift:ability", false]]]);
	assert.deepEqual(collect([{choose: {from: ["int", "wis"], count: 2}}]), [[["int", 1, undefined], ["wis", 1, undefined]], [["gift:ability", false]]]);
	assert.deepEqual(collect([{str: 1}, {dex: 1}]), [[], [["gift:ability:alt", true]]]);
	assert.deepEqual(collect([{str: 1}, {dex: 1}], {"gift:ability:alt": 1})[0], [["dex", 1, undefined]]);
});

test("the inventory gives the spells and the defenses of active items, and a note for an item that is not there", () => {
	const inventory = [{id: "a", ref: "belt|hb", equipped: true}, {id: "b", ref: "manual|hb", attuned: true}, {id: "c", ref: "lost|hb"}];
	const {rules, notes} = baseCollectors({inventory}, idx);
	const {rows, active, attunedCount, spells, defenses} = readInventory(rules, notes);
	assert.deepEqual([rows.map(r => r.item.name), active.length, attunedCount], [["Belt", "Manual"], rows.filter(r => r.active).length, 1]);
	assert.deepEqual([spells.map(s => [s.item, s.entryId, s.spells.length]), defenses], [[["Belt", "a", 1]], [{kind: "resist", value: "Fire"}]]);
	assert.deepEqual(notes.list, [{key: "warn.unknownItem", params: {ref: "lost|hb"}}]);
});
