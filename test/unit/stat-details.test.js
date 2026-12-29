// Small values of a stat block that were wrong or missing.
import {test} from "node:test";
import assert from "node:assert/strict";
import {stripTags} from "../../shared/util.js";
import {monsterAttacks} from "../../shared/engine/companions.js";
import {buildMonsterStat, copyStat} from "../../shared/monster-stat.js";
import {defenseList, npcFromStat, npcStat} from "../../shared/npc/npc.js";
import {readRollTable} from "../../shared/roll-table.js";

const monster = fields => buildMonsterStat({name: "Mock Thing", source: "HB", ...fields}, "mock thing|hb");

test("an attack that says \"ranged\" gives its range", () => {
	const ranges = text => monsterAttacks({actions: [{name: "Bow", entries: [`{@atk rw} {@hit 4} to hit, ${text}, one target.`]}]})[0].ranges;
	assert.deepEqual(ranges("ranged 150/600 ft."), ["150/600"]);
	assert.deepEqual(ranges("reach 5 ft. or ranged 20/60 ft."), ["5", "20/60"]);
	assert.deepEqual(ranges("range 30/120 ft."), ["30/120"]);
});

test("a note counts for all types of its group, so a semicolon stands beside the group", () => {
	const note = "from dull attacks";
	const stat = monster({
		resist: ["fire", {resist: ["cold", "acid"], note, cond: true}, {special: "all damage at night"}],
		immune: [{immune: ["poison"], note: "(while it sleeps)"}],
		conditionImmune: [{conditionImmune: ["prone"], note: "(while it swims)"}],
	});
	assert.equal(stat.resist, "fire; cold, acid from dull attacks; all damage at night");
	assert.equal(stat.immune, "poison (while it sleeps)");
	assert.equal(stat.conditionImmune, "prone (while it swims)");
	assert.equal(npcStat(npcFromStat(stat, {ruleset: "2024"})).resist, stat.resist, "a copy for an NPC says the same");
});

test("a single group of types with a note says that the note counts for all of them", () => {
	const list = [{resist: ["cold", "acid"], preNote: "while it swims,", note: "from dull attacks"}];
	const {resist} = monster({resist: list});
	assert.equal(resist, "while it swims, cold, acid from dull attacks");
	assert.deepEqual(monster({resist: ["fire", {resist: ["cold"], note: "from dull attacks"}]}).resist, "fire; cold from dull attacks");
	assert.equal(monster({resist: ["fire", "cold", {resist: ["acid"]}]}).resist, "fire, cold, acid");
});

test("a defense line of the form keeps a group with a note together", () => {
	const known = ["fire", "cold", "acid", "poison"];
	assert.deepEqual(defenseList("Fire, cold; acid, poison from dull (iron; stone) attacks", known), ["fire", "cold", {special: "acid, poison from dull (iron; stone) attacks"}]);
	assert.deepEqual(defenseList("fire; cold", known), ["fire", "cold"]);
	assert.deepEqual(defenseList("fire, acid from dull attacks", known), [{special: "fire, acid from dull attacks"}]);
});

test("a table in a stat block keeps the roll of its cells", () => {
	const rows = [
		[{type: "cell", roll: {exact: 1}}, "First"],
		[{type: "cell", roll: {min: 2, max: 3, pad: true}}, "Second"],
		[{type: "cell", roll: {exact: 4}, entry: "4"}, "Third"],
	];
	const stat = monster({action: [{name: "Ray", entries: [{type: "table", colLabels: ["d4", "Effect"], rows}]}]});
	const [table] = stat.actions[0].entries;
	assert.deepEqual(table.rows.map(r => r[0]), rows.map(r => r[0]));
	assert.equal(readRollTable(table).lines.length, 3);
	assert.deepEqual(copyStat(stat).actions, stat.actions);
	assert.deepEqual(npcStat(npcFromStat(stat, {ruleset: "2024"})).actions, stat.actions);
});

test("a roll of a cell that is not numbers does not come along", () => {
	const cells = [{type: "cell", roll: "1"}, {type: "cell", roll: {exact: "<b>"}}, {type: "cell", roll: {min: 1}}, {type: "cell", roll: {exact: Infinity, other: 1}}, {type: "cell", roll: [1]}];
	const stat = monster({trait: [{name: "Odd", entries: [{type: "table", rows: [cells]}]}]});
	assert.deepEqual(stat.traits[0].entries[0].rows[0], cells.map(() => ({type: "cell"})));
});

test("the tag for the own spell save DC reads as words", () => {
	assert.equal(stripTags("Make a save against {@dcYourSpellSave}."), "Make a save against your spell save DC.");
	assert.equal(stripTags("{@dcYourSpellSave the DC of the caster}"), "the DC of the caster");
	assert.equal(stripTags("{@hitYourSpellAttack} to hit"), "your spell attack modifier to hit");
	assert.equal(stripTags("{@hitYourSpellAttack The bonus of the caster}"), "The bonus of the caster");
});
