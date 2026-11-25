import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const char = sourcePolicy => ({
	...newCharacter({ruleset: "2024", sourcePolicy}),
	species: {key: "testling|tst"},
	background: {key: "sentinel|tst"},
	levels: [{class: "fighter|tst", hp: null}],
});
const languages = c => evaluate(c, idx).choices.find(d => d.id === "origin:languages").options.map(o => o.value);

test("languages: with no source list, a choice offers the languages of the core books only", () => {
	const all = languages(char({mode: "all", list: []}));
	assert.ok(all.includes("elvish") && all.includes("dwarvish"), "core languages are there");
	assert.ok(!all.includes("worldspeak"), "a language of a setting book is not");
	assert.ok(!languages(char({mode: "blacklist", list: []})).includes("worldspeak"), "a block list does not add setting languages");
});

test("languages: a party that allows a setting book gets its languages", () => {
	const set = languages(char({mode: "whitelist", list: ["TST", "TSW"]}));
	assert.ok(set.includes("worldspeak"));
	assert.ok(set.includes("elvish"));
	assert.ok(!languages(char({mode: "whitelist", list: ["TST"]})).includes("worldspeak"), "a source that is not on the list stays out");
});

test("languages: the choice never offers Common again or a secret language", () => {
	for (const policy of [{mode: "all", list: []}, {mode: "whitelist", list: ["TST", "TSW"]}]) {
		const options = languages(char(policy));
		assert.ok(!options.includes("common"));
		assert.ok(!options.includes("thieves' cant") && !options.includes("druidic"));
	}
});
