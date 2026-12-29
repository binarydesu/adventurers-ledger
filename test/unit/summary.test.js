// What a party and the list of characters show of a character. The server refuses a summary outside its limits.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {randomCharacter} from "../../shared/engine/random-character.js";
import {validateSummary} from "../../shared/character.js";
import {computeSummary} from "../../client/src/lib/summary.js";
import {fighter, wizard} from "../helpers/sheet-characters.mjs";
import {seededRand} from "../helpers/helpers.mjs";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const summaryOf = char => computeSummary(evaluate(char, idx), char);

test("the summary has the values of the sheet", () => {
	for (const make of [fighter, wizard]) {
		const {sheet, pending} = evaluate(make(), idx);
		const s = summaryOf(make());
		assert.deepEqual(
			[s.level, s.hpMax, s.ac, s.initiative, s.speed, s.passivePerception, s.passiveInsight, s.passiveInvestigation, s.pending, s.spellDc, s.slots],
			[sheet.totalLevel, sheet.hp.max, sheet.ac.value, sheet.initiative, sheet.speed.walk, sheet.passives.perception, sheet.passives.insight, sheet.passives.investigation, pending, sheet.spellcasting.classes[0]?.dc ?? null, sheet.spellcasting.slots.slice(0, 9)],
		);
		assert.ok(s.classes.startsWith(`${sheet.classes[0].name} ${sheet.classes[0].level}`), s.classes);
		assert.equal(s.species, sheet.species.name);
	}
});

test("the summary shows the spent uses of a feature", () => {
	const char = fighter();
	const [counter] = evaluate(char, idx).sheet.resources.filter(r => !r.unlimited);
	assert.ok(counter, "the fighter of the tests has a feature with uses");
	char.state.resourcesUsed = {[counter.id]: 1};
	assert.deepEqual(summaryOf(char).resources.find(r => r.name === counter.name), {name: counter.name, max: counter.max, used: 1});
});

test("the server takes every summary as it is, also one with values outside the limits", () => {
	for (let i = 0; i < 20; i++) {
		const s = summaryOf(randomCharacter(idx, {ruleset: i % 2 ? "2014" : "2024", level: i + 1, rand: seededRand(i + 1)}));
		assert.deepEqual(validateSummary(s), s);
	}
	const result = evaluate(fighter(), idx);
	Object.assign(result.sheet, {initiative: 300, hp: {max: 50000}, ac: {value: -4}, passives: {perception: 500, insight: -2, investigation: NaN}, speed: {walk: 5000}, resources: [{id: "x", name: "x".repeat(200), max: 5000}]});
	const s = computeSummary(result, fighter());
	assert.deepEqual([s.initiative, s.hpMax, s.ac, s.passivePerception, s.passiveInsight, s.passiveInvestigation, s.speed, s.resources[0].max, s.resources[0].name.length], [40, 9999, 0, 99, 0, 0, 999, 999, 80]);
	assert.deepEqual(validateSummary(s), s);
});
