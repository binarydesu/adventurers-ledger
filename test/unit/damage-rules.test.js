// Vulnerability, sudden death, and the damage of a hit with its reason. All data are invented.
import assert from "node:assert/strict";
import {test} from "node:test";
import {correctHit, noteHit, hpSnapshot} from "../../shared/engine/concentration.js";
import {diesAtOnce, markDead, resistedDamage, specialTypes} from "../../shared/engine/damage.js";
import {runKeeper} from "../helpers/keeper.mjs";

const both = (name, check) => {
	for (const ruleset of ["2014", "2024"]) test(`${name} (${ruleset})`, () => check(ruleset));
};

test("a vulnerability doubles the damage, after a resistance has halved it", () => {
	const fire = {resist: [], immune: [], vulnerable: ["fire"]};
	assert.deepEqual(resistedDamage(7, "fire", fire), {damage: 14, reason: "vulnerable"});
	assert.deepEqual(resistedDamage(7, "cold", fire), {damage: 7, reason: null});
	assert.deepEqual(resistedDamage(7, null, fire), {damage: 7, reason: null});
	assert.deepEqual(resistedDamage(25, "fire", {...fire, resist: ["fire"]}), {damage: 24, reason: "both"});
	assert.deepEqual(resistedDamage(25, "fire", {...fire, immune: ["fire"]}), {damage: 0, reason: "immune"});
});

test("the buttons are for the types whose damage differs from damage without a type", () => {
	assert.deepEqual(specialTypes({resist: ["fire"], immune: ["cold"], vulnerable: ["acid"]}), ["acid", "cold", "fire"]);
	assert.deepEqual(specialTypes({resist: ["all damage"], immune: ["poison"]}), ["poison"]);
	assert.deepEqual(specialTypes({resist: ["fire"], vulnerable: ["fire"]}), []);
	assert.deepEqual(specialTypes({}), []);
});

both("a vulnerability comes from a species, from a feature, from an item and by hand", ruleset => {
	const sheet = runKeeper({
		ruleset, species: {vulnerable: ["bludgeoning"]}, features: [{name: "Bark", entries: ["You have vulnerability to fire damage."]}],
		items: [{name: "Cursed Coat", type: "HA", ac: 18, vulnerable: ["cold"], entries: ["While cursed you have vulnerability to cold damage."]}],
		char: {customDefenses: [{id: "a", kind: "vulnerable", value: "acid", note: null}]},
	}).sheet;
	assert.deepEqual(sheet.vulnerable, ["acid", "bludgeoning", "cold", "fire"]);
	assert.deepEqual(sheet.defenseSources.vulnerable, {acid: [], bludgeoning: ["Folk"], cold: ["Cursed Coat"], fire: ["Bark"]});
});

both("a vulnerability of an item that counts only for a time stays off the sheet, and a note names it", ruleset => {
	const items = [{name: "Odd Deck", vulnerable: ["fire"], entries: ["Your skin becomes rough, but you have vulnerability to fire damage."]}];
	const {sheet, warnings} = runKeeper({ruleset, items: items.map(item => ({...item, entries: [{type: "table", rows: [["1", ...item.entries]]}]}))});
	assert.deepEqual(sheet.vulnerable, []);
	assert.ok(warnings.some(({key, params}) => key === "warn.data" && params.name === "Odd Deck" && params.field === "vulnerable"));
});

both("a vulnerability that depends on something gives nothing", ruleset => {
	const features = ["If you fail, you have vulnerability to fire damage.", "Creatures of your choice have vulnerability to cold damage."];
	assert.deepEqual(runKeeper({ruleset, features}).sheet.vulnerable, []);
});

test("damage that is left as high as the maximum kills at once", () => {
	const state = (current, temp = 0) => ({hp: {current, temp}});
	assert.equal(diesAtOnce(state(6), 18, 12), true); // the example of the 2014 rules: 6 of 12 hit points, 18 damage
	assert.equal(diesAtOnce(state(6), 17, 12), false);
	assert.equal(diesAtOnce(state(6, 1), 18, 12), false);
	assert.equal(diesAtOnce(state(0), 12, 12), true);
	assert.equal(diesAtOnce(state(0), 11, 12), false);
	assert.equal(diesAtOnce(state(null), 24, 12), true);
	assert.equal(diesAtOnce(state(0), 5, 0), false);
	const form = {hp: {current: 6, temp: 0}, wildShape: {pool: true, hp: 10}};
	assert.deepEqual([diesAtOnce(form, 27, 12), diesAtOnce(form, 28, 12)], [false, true]);
});

test("a corrected damage takes the sudden death back, and gives it", () => {
	const s = {hp: {current: 6, temp: 0}, wildShape: null, deathSaves: {success: 0, fail: 0}, concentration: "bless|tst", concentrationChecks: []};
	const before = hpSnapshot(s);
	s.hp.current = 0;
	markDead(s);
	noteHit(s, {id: "a", damage: 30, before});
	correctHit(s, "a", 3, 12);
	assert.deepEqual([s.hp.current, s.deathSaves.fail], [3, 0]);
	correctHit(s, "a", 30, 12);
	assert.deepEqual([s.hp.current, s.deathSaves.fail], [0, 3]);
});
