// The dice log that stays over a reload. The storage is shared with the 5etools site, so damaged data must not reach the page.
import test from "node:test";
import assert from "node:assert/strict";
import {rollDice} from "../../shared/dice.js";
import {readRolls, saveRolls} from "../../client/src/lib/dice-store.js";

const memory = () => {
	const data = new Map();
	return {getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), data};
};
const roll = (id, label = "Attack") => ({id, label, kind: "attack", username: "Anna", characterName: null, result: rollDice("1d20+4")});

test("the rolls come back for the same user only, newest first and at most 50", () => {
	const storage = memory();
	const rolls = Array.from({length: 60}, (_, i) => roll(`r${i}`));
	saveRolls("u1", rolls, storage);
	assert.deepEqual(readRolls("u1", storage), rolls.slice(0, 50));
	assert.deepEqual(readRolls("u2", storage), []);
});

test("damaged entries stay out, and damaged storage gives an empty log", () => {
	const storage = memory();
	const good = roll("good");
	const broken = [null, 3, {}, {id: "a"}, {...good, id: 5}, {...good, label: {a: 1}}, {...good, text: {a: 1}}, {...good, result: {total: 3}}, {...good, result: {...good.result, total: "3"}}, {...good, result: {...good.result, parts: [{type: "dice"}]}}];
	saveRolls("u1", [...broken, good], storage);
	assert.deepEqual(readRolls("u1", storage), [good]);
	for (const text of ["", "{", "null", "[]", "{\"user\":\"u1\"}", "{\"user\":\"u1\",\"rolls\":5}"]) {
		storage.data.set("ledger.diceLog", text);
		assert.deepEqual(readRolls("u1", storage), [], text);
	}
	const full = {getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("full"); }};
	assert.doesNotThrow(() => saveRolls("u1", [good], full));
	assert.deepEqual(readRolls("u1", full), []);
});
