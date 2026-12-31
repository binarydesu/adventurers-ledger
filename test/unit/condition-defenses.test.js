// A condition without an effect because of an immunity, and the defenses that a condition gives. The conditions are invented
// entries with the names of the rules.
import assert from "node:assert/strict";
import {test} from "node:test";
import {defenseNames, resistedDamage} from "../../shared/engine/damage.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {keeperCase, runKeeper} from "../helpers/keeper.mjs";

const both = (name, check) => {
	for (const ruleset of ["2014", "2024"]) test(`${name} (${ruleset})`, () => check(ruleset));
};
const conditions = data => data.condition.push(...["Petrified", "Restrained"].map(name => ({name, source: "TST", entries: ["Test."]})));
const AMULET = {name: "Amulet", conditionImmune: ["poisoned"]};
const sheetOf = (ruleset, state, opts = {}) => runKeeper({ruleset, change: conditions, char: {state}, ...opts}).sheet;

both("an immunity takes the effect of the condition away, and the sheet names what gives it", ruleset => {
	const state = {conditions: ["poisoned|tst"]};
	assert.ok(sheetOf(ruleset, state).rollMods.some(m => m.name === "Poisoned"));
	const char = {state, inventory: [{id: "i0", ref: "amulet|hb", qty: 1, equipped: true}]};
	const safe = sheetOf(ruleset, state, {items: [AMULET], char});
	assert.deepEqual(safe.rollMods, []);
	assert.deepEqual(safe.withoutEffect, [{name: "Poisoned", note: "immune", by: ["Amulet"]}]);
	assert.equal(safe.passives.perception, 10 + safe.skills.perception.total);
});

both("an immunity from the player by hand counts too, and has no name", ruleset => {
	const char = {state: {conditions: ["restrained|tst"]}, customDefenses: [{id: "a", kind: "conditionImmune", value: "restrained", note: null}]};
	const sheet = sheetOf(ruleset, null, {char});
	assert.deepEqual([sheet.speedZero, sheet.speed.walk], [null, 30]);
	assert.deepEqual(sheet.withoutEffect, [{name: "Restrained", note: "immune", by: []}]);
});

both("an immunity to exhaustion", ruleset => {
	const tired = sheetOf(ruleset, {exhaustion: 3});
	const fresh = sheetOf(ruleset, {exhaustion: 0});
	const safe = sheetOf(ruleset, null, {features: ["You are immune to exhaustion."], char: {
		state: {exhaustion: 3}, customDefenses: [{id: "a", kind: "conditionImmune", value: "exhaustion", note: null}],
	}});
	assert.notEqual(tired.speed.walk, fresh.speed.walk);
	assert.deepEqual([safe.exhaustion, safe.speed.walk, safe.saves.dex.total], [0, fresh.speed.walk, fresh.saves.dex.total]);
	assert.equal(safe.withoutEffect[0].name, "Exhaustion");
});

both("petrified: resistance to all damage, and no effect of Poisoned", ruleset => {
	const sheet = sheetOf(ruleset, {conditions: ["petrified|tst", "poisoned|tst"]});
	assert.deepEqual(sheet.resist, ["all damage"]);
	assert.deepEqual(sheet.defenseSources.resist["all damage"], ["Petrified"]);
	assert.ok(sheet.conditionImmune.includes("poisoned"));
	assert.deepEqual(sheet.withoutEffect, [{name: "Poisoned", note: "immune", by: ["Petrified"]}]);
	assert.deepEqual(resistedDamage(15, "fire", sheet), {damage: 7, reason: "resist"});
	assert.deepEqual(resistedDamage(15, null, sheet), {damage: 7, reason: "resist"});
	assert.deepEqual(defenseNames("resist", "fire", sheet), ["Petrified"]);
});

test("petrified: only the 2014 rules give an immunity to poison damage", () => {
	assert.deepEqual(sheetOf("2014", {conditions: ["petrified|tst"]}).immune, ["poison"]);
	assert.deepEqual(sheetOf("2024", {conditions: ["petrified|tst"]}).immune, []);
});

both("the file for Foundry has no defense that ends with a condition", ruleset => {
	const {char, idx} = keeperCase({ruleset, change: conditions, species: {resist: ["cold"], vulnerable: ["fire"]}, char: {state: {conditions: ["petrified|tst"]}}});
	const {dr, di, dv, ci} = exportFoundryActor(char, evaluate(char, idx), idx).system.traits;
	assert.deepEqual([dr, di, dv, ci].map(({value, custom}) => [...value, custom]), [["cold", ""], [""], ["fire", ""], [""]]);
});
