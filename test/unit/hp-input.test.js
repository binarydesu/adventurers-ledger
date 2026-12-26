import {test} from "node:test";
import assert from "node:assert/strict";
import {parseHpText, applyHpOp, currentHp, hpBar, parseCounterText} from "../../client/src/lib/hp-input.js";

test("hp input: a sign sets the kind of the change", () => {
	assert.deepEqual(parseHpText("-5"), {kind: "damage", n: 5});
	assert.deepEqual(parseHpText("+8"), {kind: "heal", n: 8});
	assert.deepEqual(parseHpText("=12"), {kind: "set", n: 12});
	assert.deepEqual(parseHpText("t4"), {kind: "temp", n: 4});
	assert.deepEqual(parseHpText("T4"), {kind: "temp", n: 4});
});

test("hp input: spaces, unicode minus signs and a missing sign are handled", () => {
	assert.deepEqual(parseHpText("  - 7 "), {kind: "damage", n: 7});
	assert.deepEqual(parseHpText("−5"), {kind: "damage", n: 5}, "the real minus sign");
	assert.deepEqual(parseHpText("–3"), {kind: "damage", n: 3}, "the en dash");
	assert.deepEqual(parseHpText("6"), {kind: "damage", n: 6}, "no sign: the default kind");
	assert.deepEqual(parseHpText("6", "heal"), {kind: "heal", n: 6}, "no sign: the kind of the button");
	assert.deepEqual(parseHpText("-6", "heal"), {kind: "damage", n: 6}, "a typed sign beats the button");
});

test("hp input: nothing useful gives null", () => {
	for (const bad of ["", " ", "abc", "-", "+", "5+3", "1.5", "--4", "-0", "+0", "t0", "12345", "-999999", null, undefined, 5, {}]) assert.equal(parseHpText(bad), null, String(bad));
	assert.deepEqual(parseHpText("=0"), {kind: "set", n: 0}, "setting to 0 is allowed");
});

const state = (current, temp = 0) => ({hp: {current, temp}, deathSaves: {success: 2, fail: 1}});

test("hp change: damage uses temporary hit points first and stops at 0", () => {
	const s = state(10, 4);
	applyHpOp(s, 20, {kind: "damage", n: 6});
	assert.deepEqual(s.hp, {current: 8, temp: 0});
	applyHpOp(s, 20, {kind: "damage", n: 50});
	assert.equal(s.hp.current, 0);
});

test("hp change: healing stops at the maximum and clears the death saves above 0", () => {
	const s = state(0);
	applyHpOp(s, 20, {kind: "heal", n: 5});
	assert.equal(s.hp.current, 5);
	assert.deepEqual(s.deathSaves, {success: 0, fail: 0});
	applyHpOp(s, 20, {kind: "heal", n: 500});
	assert.equal(s.hp.current, 20);
});

test("hp change: temporary hit points do not stack, and set clamps to the maximum", () => {
	const s = state(10, 5);
	applyHpOp(s, 20, {kind: "temp", n: 3});
	assert.equal(s.hp.temp, 5, "the higher value stays");
	applyHpOp(s, 20, {kind: "temp", n: 9});
	assert.equal(s.hp.temp, 9);
	applyHpOp(s, 20, {kind: "set", n: 99});
	assert.equal(s.hp.current, 20);
	s.deathSaves = {success: 1, fail: 2};
	applyHpOp(s, 20, {kind: "set", n: 0});
	assert.deepEqual([s.hp.current, s.deathSaves], [0, {success: 1, fail: 2}], "at 0 the death saves go on");
});

test("hp change: a missing current value counts as the maximum, and a bad operation changes nothing", () => {
	const s = {hp: {current: null, temp: 0}, deathSaves: {success: 0, fail: 0}};
	applyHpOp(s, 12, {kind: "damage", n: 2});
	assert.equal(s.hp.current, 10);
	const before = structuredClone(s);
	applyHpOp(s, 12, null);
	applyHpOp(s, 12, {kind: "explode", n: 3});
	assert.deepEqual(s, before);
});

test("counter input: a sign changes the remaining uses, a plain number sets them", () => {
	assert.equal(parseCounterText("-5", 20, 25), 15);
	assert.equal(parseCounterText("+3", 20, 25), 23);
	assert.equal(parseCounterText("+30", 20, 25), 25, "stops at the maximum");
	assert.equal(parseCounterText("-30", 20, 25), 0, "stops at 0");
	assert.equal(parseCounterText("12", 20, 25), 12);
	assert.equal(parseCounterText("=7", 20, 25), 7);
	assert.equal(parseCounterText("99", 20, 25), 25);
	assert.equal(parseCounterText("−2", 20, 25), 18);
	for (const bad of ["", "x", "-", "1.5", null, undefined]) assert.equal(parseCounterText(bad, 20, 25), null, String(bad));
});

test("currentHp: a lower maximum caps the current hit points, and damage counts from there", () => {
	assert.equal(currentHp({hp: {current: 59}}, 44), 44);
	assert.equal(currentHp({hp: {current: 12}}, 44), 12);
	assert.equal(currentHp({hp: {current: null}}, 44), 44);
	assert.equal(currentHp({hp: {current: 12}}, 0), 12); // the maximum is not known
	const s = {hp: {current: 59, temp: 0}, deathSaves: {success: 0, fail: 0}};
	applyHpOp(s, 44, {kind: "damage", n: 3});
	assert.equal(s.hp.current, 41);
});

test("hpBar: the color counts against the maximum, and temporary hit points only share the length", () => {
	assert.deepEqual(hpBar(8, 8, 8), {level: "", width: 50, tempWidth: 50}, "a healthy character is never orange");
	assert.deepEqual(hpBar(8, 8, 992), {level: "", width: 0.8, tempWidth: 99.2});
	assert.deepEqual(hpBar(20, 40, 0), {level: "low", width: 50, tempWidth: 0});
	assert.deepEqual(hpBar(20, 40, 20), {level: "low", width: 50, tempWidth: 50});
	assert.deepEqual(hpBar(10, 40, 90), {level: "crit", width: 10, tempWidth: 90});
	assert.deepEqual(hpBar(30, 40), {level: "", width: 75, tempWidth: 0});
	assert.deepEqual(hpBar(0, 40, 5), {level: "crit", width: 0, tempWidth: 12.5});
	assert.deepEqual(hpBar(0, 0), {level: "crit", width: 0, tempWidth: 0});
});
