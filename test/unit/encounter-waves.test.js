// One monster of an encounter in more than one row: each row has its own number and its own round.
import {test} from "node:test";
import assert from "node:assert/strict";
import {ENCOUNTER_LIMITS, keepNpc, moveRow, parseEncounter, rowId, splitRow} from "../../shared/encounter-plan.js";
import {assess} from "../../shared/engine/encounter.js";
import {newMonsters} from "../../shared/initiative.js";

const wolf = (count, arrives) => ({key: "wolf|t", name: "Wolf", cr: "1", count, ...(arrives ? {arrives} : {})});
const NPC = "npc-00000001";
const mira = (count, arrives) => ({npcId: NPC, name: "Mira", cr: "2", count, ...(arrives ? {arrives} : {})});
const parse = monsters => parseEncounter({name: "Bridge", monsters}, {id: "enc-000001", version: 1, isId: v => v === NPC}).monsters;
const show = rows => rows.map(m => `${m.count}@${m.arrives || 1}`).join(" ");
const split = (rows, i) => splitRow(rows, rowId(rows[i]));

test("a split gives half of the monsters a row for the next free round", () => {
	assert.equal(show(split([wolf(6)], 0)), "3@1 3@2");
	assert.equal(show(split([wolf(5), mira(2)], 0)), "3@1 2@2 2@1");
	assert.equal(show(split([wolf(4), wolf(2, 2), wolf(1, 3)], 0)), "2@1 2@4 2@2 1@3");
	assert.equal(show(split([wolf(4, 99)], 0)), "2@99 2@98");
	const one = [wolf(1)];
	assert.equal(split(one, 0), one);
	assert.equal(splitRow(one, "bear|t|1"), one, "the row is gone");
	const full = Array.from({length: ENCOUNTER_LIMITS.monsters}, (_, i) => ({...wolf(2), key: `m${i}|t`}));
	assert.equal(split(full, 0), full);
	assert.deepEqual(parse(split([mira(2)], 0)), [mira(1), mira(1, 2)]);
});

test("a new round for a row: two rows of one monster with the same round become one", () => {
	const rows = [wolf(3), wolf(2, 3), mira(1, 3)];
	const move = (i, arrives) => moveRow(rows, rowId(rows[i]), arrives);
	assert.equal(show(move(1, 5)), "3@1 2@5 1@3");
	assert.equal(show(move(1, undefined)), "5@1 1@3");
	assert.deepEqual(move(0, 3), [wolf(5, 3), mira(1, 3)]);
	assert.ok(!("arrives" in move(1, undefined)[0]));
	assert.equal(moveRow([wolf(20), wolf(11, 2)], rowId(wolf(11, 2)), undefined), null, "one row has room for 30");
	assert.equal(moveRow(rows, "bear|t|1", 2), rows);
});

test("an encounter takes the same monster once for each round", () => {
	assert.deepEqual(parse([wolf(3), wolf(3, 3), mira(1), mira(1, 2)]), [wolf(3), wolf(3, 3), mira(1), mira(1, 2)]);
	assert.throws(() => parse([wolf(3, 3), wolf(1, 3)]), /once for each round/);
	assert.throws(() => parse([wolf(3), {...wolf(1), key: "WOLF|T"}]), /once for each round/);
});

test("a deleted NPC keeps its last name in all of its rows", () => {
	const list = [{version: 1, monsters: [mira(1), wolf(1), mira(2, 4)]}];
	assert.deepEqual(keepNpc(list, NPC, {name: "New", cr: "3"}), [{version: 2, monsters: [{...mira(1), name: "New", cr: "3"}, wolf(1), {...mira(2, 4), name: "New", cr: "3"}]}]);
	assert.equal(keepNpc(list, NPC, {name: "Mira", cr: "2"}), null);
});

test("the difficulty counts all rows, and the same monster is one kind", () => {
	const rate = monsters => assess({levels: [5, 5, 5, 5], monsters, ruleset: "2024", tables: null});
	const [one, two] = [rate([wolf(4)]), rate([wolf(1), wolf(1, 2), wolf(1, 3), wolf(1, 4)])];
	assert.deepEqual([two.count, two.benchmark, two.hints], [one.count, one.benchmark, one.hints]);
});

test("the numbers go on over the rows without a gap", () => {
	let n = 0;
	const add = (list, count, more) => [...list, ...newMonsters(list, "Wolf", count, {initBonus: 0, playersName: "Beast"}, {group: true, roll: () => null, newId: () => `id${++n}`, more})];
	const names = list => list.map(c => `${c.name}/${c.playersName}`);
	assert.deepEqual(names(add(add([], 1, true), 2, true)), ["Wolf 1/Beast 1", "Wolf 2/Beast 2", "Wolf 3/Beast 3"]);
	assert.deepEqual(names(add([], 1, false)), ["Wolf/Beast"]);
});
