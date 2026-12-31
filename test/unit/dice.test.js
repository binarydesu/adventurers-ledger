import {test} from "node:test";
import assert from "node:assert/strict";
import {parseDice, readRollResult, rollDice, DiceError, d20Expr, describeRoll} from "../../shared/dice.js";
import {seededRand} from "../helpers/helpers.mjs";

test("parses simple expressions", () => {
	assert.deepEqual(parseDice("1d20+5").map(t => t.type), ["dice", "const"]);
	assert.equal(parseDice("d6")[0].count, 1);
	assert.deepEqual(parseDice("4d6kh3")[0].keep, {mode: "kh", n: 3});
	assert.equal(parseDice("2d6 - 1")[1].sign, -1);
});

test("rejects invalid or abusive expressions", () => {
	for (const bad of ["", "abc", "1d1", "101d6", "1d100000", "1d20+1001", "d", "1d6kh7", "1+".repeat(20) + "1", "x".repeat(200), "1d6;rm -rf"]) {
		assert.throws(() => parseDice(bad), DiceError, bad);
	}
});

test("rolls are within bounds and totals add up", () => {
	const rand = seededRand(42);
	for (let i = 0; i < 500; i++) {
		const r = rollDice("2d6+3", {rand});
		assert.ok(r.total >= 5 && r.total <= 15);
		assert.equal(r.total, r.parts[0].rolls.reduce((a, b) => a + b, 0) + 3);
	}
});

test("advantage keeps the higher d20", () => {
	const rand = seededRand(7);
	for (let i = 0; i < 200; i++) {
		const r = rollDice("1d20+2", {mode: "advantage", rand});
		const d = r.parts[0];
		assert.equal(d.rolls.length, 2);
		assert.equal(r.natural, Math.max(...d.rolls));
		assert.equal(r.total, Math.max(...d.rolls) + 2);
	}
});

test("keep highest drops the lowest die", () => {
	const r = rollDice("4d6kh3", {rand: seededRand(3)});
	const sorted = [...r.parts[0].rolls].sort((a, b) => b - a);
	assert.equal(r.total, sorted[0] + sorted[1] + sorted[2]);
	assert.equal(describeRoll({parts: [{type: "dice", sign: 1, rolls: [4, 1, 6, 5], kept: [0, 2, 3]}, {type: "const", sign: -1, value: 2}], total: 13}), "[4, ~1~, 6, 5] − 2 = 13");
});

test("d20Expr formats modifiers", () => {
	assert.equal(d20Expr(0), "1d20");
	assert.equal(d20Expr(3), "1d20+3");
	assert.equal(d20Expr(-2), "1d20-2");
});

test("terms in brackets with *2 count twice, also in the log and after it was read again", () => {
	const result = rollDice("(1d8 + 4)*2+1d6", {rand: () => 5});
	assert.equal(result.total, 23);
	assert.equal(describeRoll(result), "([5] + 4) × 2 + [5] = 23");
	assert.deepEqual(readRollResult(JSON.parse(JSON.stringify(result))), result);
	assert.equal(describeRoll(rollDice("(3)*2")), "(3) × 2 = 6");
	for (const bad of ["(1d8+4)*3", "(1d8+4)", "((1d8))*2", "()*2", "2*(1d8)", "(1d8)*2*2", "(1d8)*24", `(${"1+".repeat(12)}1)*2`]) assert.throws(() => parseDice(bad), DiceError, bad);
	assert.equal(readRollResult({total: 4, parts: [{type: "const", sign: 1, value: 2, times: 99}]}).parts[0].times, undefined, "another number is not from this app");
});
