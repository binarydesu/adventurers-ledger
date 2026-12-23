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

test("languages: a free choice leaves out the tongues of single monsters, but keeps one that was chosen before", () => {
	const feat = {name: "Polyglot", source: "TST", category: "O", languageProficiencies: [{any: 1}]};
	const background = {name: "Traveler", source: "TST", edition: "one", feats: [{"polyglot|tst": true}], entries: []};
	const own = {...idx, feats: new Map([...idx.feats, ["polyglot|tst", feat]]), backgrounds: new Map([...idx.backgrounds, ["traveler|tst", background]])};
	const run = (policy, choices = {}) => {
		const c = {...char(policy), background: {key: "traveler|tst"}, choices};
		const res = evaluate(c, own);
		const choice = res.choices.find(d => d.labelKey === "choice.language" && d.id !== "origin:languages");
		return {id: choice.id, options: choice.options.map(o => o.value), known: res.sheet.proficiencies.languages};
	};
	const all = run({mode: "all", list: []});
	assert.ok(all.options.includes("draconic") && all.options.includes("elvish"), "standard and rare languages are there");
	assert.ok(!all.options.includes("gelatinous"));
	const world = run({mode: "whitelist", list: ["TST", "TSW"]}).options;
	assert.ok(world.includes("hill dialect") && !world.includes("gelatinous"), "a dialect of an allowed setting book stays");
	assert.ok(run({mode: "all", list: []}, {[all.id]: ["gelatinous"]}).known.includes("gelatinous"));
});
