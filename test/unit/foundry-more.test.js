// More of the Foundry VTT export and import: the speeds, the initiative, the points of classes and the charges of items.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex, seededRand} from "../helpers.mjs";
import {newCharacter, validateCharacter} from "../../shared/character.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {randomCharacter} from "../../shared/engine/random-character.js";
import {exportFoundryActor, FOUNDRY_FLAG} from "../../shared/foundry.js";
import {importFoundryActor} from "../../shared/foundry-import.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const make = (opts, extra = {}) => {
	const c = randomCharacter(idx, {level: 5, rand: seededRand(3), ...opts});
	return validateCharacter({...c, ...extra, state: {...c.state, ...extra.state}});
};
const fighter = extra => make({ruleset: "2024", classKey: "fighter|tst"}, extra);
const barbarian = extra => make({ruleset: "2014", classKey: "barbarian|ts1"}, extra);

/** The file of a character. `edit` can change what the sheet has. */
function exportJson (char, edit = () => {}) {
	const res = evaluate(char, idx);
	edit(res);
	return JSON.parse(JSON.stringify(exportFoundryActor(char, res, idx)));
}
const itemOf = (actor, name) => actor.items.find(i => i.name === name);
const modifier = (target, value) => ({id: `m-${target}`, target, value, note: null});

// -------------------------------------------------------------------------------------------------
// Speeds

test("export: a walking speed of 0 is 0 at the actor and at the species, and other speeds of 0 stay out", () => {
	const speeds = speed => {
		const actor = exportJson(fighter(), res => { res.sheet.speed = speed; });
		return [actor.system.attributes.movement, actor.items.find(i => i.type === "race").system.movement];
	};
	assert.deepEqual(speeds({walk: 0, fly: 40, swim: 0}), [{units: "ft", walk: 0, fly: 40}, {walk: 0, units: "ft"}]);
	assert.deepEqual(speeds({walk: 25}), [{units: "ft", walk: 25}, {walk: 25, units: "ft"}]);
	// Without a number on the sheet, the species has the usual speed.
	for (const speed of [{fly: 40}, {walk: null, fly: 40}, {walk: "x", fly: 40}]) assert.deepEqual(speeds(speed), [{units: "ft", fly: 40}, {walk: 30, units: "ft"}]);
});

test("export: a custom modifier that takes the whole speed away gives 0", () => {
	const actor = exportJson(fighter({customModifiers: [modifier("speed", -99)]}));
	assert.equal(actor.system.attributes.movement.walk, 0);
	assert.equal(actor.items.find(i => i.type === "race").system.movement.walk, 0);
});

// -------------------------------------------------------------------------------------------------
// Initiative

/** The initiative that dnd5e 6.1.1 computes from the file: Dexterity, the bonus, and what exhaustion takes (2024 rules). */
function foundryInitiative (actor) {
	const {abilities, attributes} = actor.system;
	return Math.floor((abilities.dex.value - 10) / 2) + Number(attributes.init?.bonus ?? 0) - (actor.flags[FOUNDRY_FLAG].ruleset === "2024" ? 2 * attributes.exhaustion : 0);
}
/** A character without a class, so that nothing else changes the initiative. */
const bare = (value, {ruleset = "2024", dex = 14, exhaustion = 0} = {}) => {
	const c = newCharacter({ruleset, name: "Ini"});
	return validateCharacter({...c, abilities: {method: "manual", base: {str: 10, dex, con: 10, int: 10, wis: 10, cha: 10}}, customModifiers: value ? [modifier("initiative", value)] : [], state: {...c.state, exhaustion}});
};

test("export: the initiative of the sheet and of Foundry are the same", () => {
	const actor = exportJson(bare(5));
	assert.equal(evaluate(bare(5), idx).sheet.initiative, 7);
	assert.deepEqual(actor.system.attributes.init, {bonus: "5"});
	assert.equal(foundryInitiative(actor), 7);
	assert.deepEqual(exportJson(bare(-3)).system.attributes.init, {bonus: "-3"});
	// Foundry adds Dexterity by itself, so a character without a bonus has no field.
	for (const dex of [8, 10, 15]) assert.equal(Object.hasOwn(exportJson(bare(0, {dex})).system.attributes, "init"), false);
});

test("export: Foundry takes the exhaustion of the 2024 rules off by itself", () => {
	for (const ruleset of ["2024", "2014"]) {
		for (const value of [5, 0]) {
			const c = bare(value, {ruleset, exhaustion: 2});
			const actor = exportJson(c);
			assert.equal(actor.system.attributes.init?.bonus, value ? "5" : undefined);
			assert.equal(foundryInitiative(actor), evaluate(c, idx).sheet.initiative);
		}
	}
});

test("export: a feat with a bonus to the initiative is in the number, because its item has no active effect", () => {
	const c = fighter();
	const {sheet, features} = evaluate(c, idx);
	assert.ok(features.some(f => f.name === "Alert"));
	assert.equal(sheet.initiative, sheet.mod.dex + sheet.pb);
	const actor = exportJson(c);
	assert.deepEqual(actor.system.attributes.init, {bonus: String(sheet.pb)});
	assert.deepEqual(itemOf(actor, "Alert").effects, []);
	assert.equal(actor.flags.dnd5e, undefined);
	assert.equal(importFoundryActor(actor, idx).result.sheet.initiative, sheet.initiative);
});

test("round trip: the bonus to the initiative counts once, and a number in the file adds nothing", () => {
	const actor = exportJson(bare(5));
	const back = importFoundryActor(actor, idx);
	assert.equal(back.result.sheet.initiative, 7);
	assert.deepEqual(exportJson(back.char).system.attributes.init, {bonus: "5"});
	delete actor.flags[FOUNDRY_FLAG];
	for (const init of [{bonus: "5"}, {bonus: 5, value: 9}, {roll: {bonus: "1d4"}}, null, "x"]) {
		actor.system.attributes.init = init;
		assert.equal(importFoundryActor(actor, idx).result.sheet.initiative, 2);
	}
});
