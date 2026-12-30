import {test} from "node:test";
import assert from "node:assert/strict";
import {anyOfYourChoice, describeProfObject} from "../../shared/engine/proficiency-words.js";

test("proficiency options read as words, not as 5etools keys", () => {
	assert.equal(describeProfObject({anyArtisansTool: 1}), "one artisan's tool");
	assert.equal(describeProfObject({anyArtisansTool: 3}), "3 artisan's tools");
	assert.equal(describeProfObject({anyMusicalInstrument: 1}), "one musical instrument");
	assert.equal(describeProfObject({anyStandard: 2}), "2 standard languages");
	assert.equal(describeProfObject({anyGamingSet: 1}), "one gaming set");
	assert.equal(describeProfObject({any: 2}), "2 skills");
});

test("proficiency options: a named tool, a choice from a list, and several parts", () => {
	assert.match(describeProfObject({"thieves' tools": true}), /thieves' tools/i);
	assert.equal(describeProfObject({choose: {from: ["history", "insight"], count: 2}}), "2 of: History, Insight");
	assert.equal(describeProfObject({choose: {from: []}}), "1 of your choice");
	assert.equal(describeProfObject({anyArtisansTool: 1, anyMusicalInstrument: 1}), "one artisan's tool, one musical instrument");
});

test("proficiency options: empty or hostile input gives text and does not throw", () => {
	for (const bad of [null, undefined, 5, "x", [], {}, {anyArtisansTool: "many"}, {choose: "x"}, {choose: {from: "x"}}]) assert.equal(typeof describeProfObject(bad), "string", String(bad));
	assert.ok(!describeProfObject({anyArtisansTool: "many"}).includes("anyArtisansTool"));
});

test("\"any\" takes its word from the field: skill, tool, language or feat", () => {
	assert.equal(describeProfObject({any: 1}, "language"), "one language");
	assert.equal(describeProfObject({any: 2}, "tool"), "2 tools");
	assert.equal(describeProfObject({any: 1}, "feat"), "one feat");
});

test("facts of an entry: a number of choices names what is chosen", () => {
	assert.equal(anyOfYourChoice("any", 2, "skill"), "2 skills of your choice");
	assert.equal(anyOfYourChoice("any", 1, "tool"), "1 tool of your choice");
	assert.equal(anyOfYourChoice("any", 1, "language"), "1 language of your choice");
	assert.equal(anyOfYourChoice("any", 1, "feat"), "1 feat of your choice");
	assert.equal(anyOfYourChoice("anyStandard", 2, "language"), "2 standard languages of your choice");
	assert.equal(anyOfYourChoice("anyArtisansTool", 1, "tool"), "1 artisan's tool of your choice");
	// A key that the app does not know stays readable.
	assert.equal(anyOfYourChoice("anyVehicleKind", 2, "tool"), "2 vehicle kinds of your choice");
});
