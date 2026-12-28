// NPCs of the DM in the encounter planner and in the initiative: pure functions.
import {test} from "node:test";
import assert from "node:assert/strict";
import {keepNpc, monsterId, parseEncounter} from "../../shared/encounter-plan.js";
import {addWaiting, newMonsters, npcFields, startFight, waves} from "../../shared/initiative.js";
import {assess} from "../../shared/engine/encounter.js";
import {monsterFilterDefs, monsterRow, npcListEntry} from "../../client/src/lib/monster-list.js";

const NPC = "aaaaaaaaaaaaaaaa";
const row = {id: NPC, name: "Mira the Mole", size: "Small or Medium", type: "humanoid (elf, spy)", cr: "2", ac: 15, hp: 22, init: 3, legendary: false};
let n = 0;
const newId = () => `id${String(++n).padStart(10, "0")}`;
const parse = monsters => parseEncounter({name: "x", monsters}, {id: "e", version: 1, isId: v => /^[a-z0-9]{12,}$/.test(v)});

test("an encounter has an NPC by its id, beside the monsters by their keys", () => {
	const {monsters} = parse([{npcId: NPC, key: "wolf|t", name: " Mira ", cr: null, count: 2, arrives: 3, note: "x"}, {key: "Wolf|T", name: "Wolf", cr: "1/4", count: 1}]);
	assert.deepEqual(monsters, [{npcId: NPC, name: "Mira", cr: null, count: 2, arrives: 3}, {key: "wolf|t", name: "Wolf", cr: "1/4", count: 1}]);
	assert.deepEqual(monsters.map(monsterId), [NPC, "wolf|t"]);
});

test("a deleted NPC leaves its last name and rating in the encounters", () => {
	const list = [{version: 1, monsters: [{npcId: NPC, name: "Old", cr: "1", count: 2}]}, {version: 4, monsters: [{key: "wolf|t", name: "Old", cr: "1", count: 1}]}];
	const now = keepNpc(list, NPC, {name: "New", cr: null});
	assert.deepEqual(now, [{version: 2, monsters: [{npcId: NPC, name: "New", cr: null, count: 2}]}, list[1]]);
	assert.equal(now[1], list[1]);
	assert.equal(keepNpc(now, NPC, {name: "New", cr: null}), null);
	assert.deepEqual(keepNpc(list, NPC, {name: "odd\u202ename", cr: "2"})[0].monsters[0], {npcId: NPC, name: "oddname", cr: "2", count: 2}, "a character that nobody sees goes away");
	assert.deepEqual(keepNpc(list, NPC, {name: "\u202e", cr: "2"})[0].monsters[0], {npcId: NPC, name: "Old", cr: "2", count: 2}, "a name that an encounter cannot store");
});

test("an NPC counts for the difficulty like a monster, and without a rating the planner says so", () => {
	const rate = cr => assess({levels: [1], monsters: [{npcId: NPC, name: "x", cr, count: 1}], ruleset: "2024", tables: null}).unknown;
	assert.deepEqual([rate("2"), rate(null)], [0, 1]);
});

test("a combatant from an NPC has a copy of its values and its id, and no key of a monster", () => {
	const made = newMonsters([], row.name, 2, npcFields(row), {group: true, roll: bonus => 10 + bonus, newId});
	assert.deepEqual(made.map(c => [c.name, c.kind, c.init, c.initBonus, c.hp, c.hpMax, c.ac, c.npcId, "monsterKey" in c]), [["Mira the Mole 1", "npc", 13, 3, 22, 22, 15, NPC, false], ["Mira the Mole 2", "npc", 13, 3, 22, 22, 15, NPC, false]]);
	const i = addWaiting(startFight({round: 1, turn: 0, started: false, combatants: []}), made.map(({group, ...c}) => ({...c, arrives: 2})));
	assert.deepEqual(waves(i).map(w => [w.name, w.ids.length, w.npcId, w.monsterKey]), [["Mira the Mole", 2, NPC, null]]);
});

test("an NPC is a row of the monster browser, with NPC as its source", () => {
	const entry = npcListEntry(row);
	const r = monsterRow(entry);
	assert.deepEqual([r.key, r.name, r.cells.type, r.cells.size, r.cells.cr, r.cells.source], [NPC, "Mira the Mole", "Humanoid", "Small/Medium", "2", "NPC"]);
	assert.deepEqual(monsterFilterDefs([r], x => x).find(g => g.id === "source").options.map(o => o.value), ["NPC"]);
	assert.equal(monsterRow(npcListEntry({...row, size: "", type: "", cr: null})).cells.cr, "—");
});
