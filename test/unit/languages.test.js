import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {randomChoiceValue} from "../../shared/engine/randomize.js";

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

test("languages: Common is known and no possible answer, and the choice never offers a secret language", () => {
	for (const policy of [{mode: "all", list: []}, {mode: "whitelist", list: ["TST", "TSW"]}]) {
		const options = languages(char(policy));
		const choice = evaluate({...char(policy), choices: {"origin:languages": ["common", "elvish"]}}, idx).choices.find(d => d.id === "origin:languages");
		assert.deepEqual([choice.value, choice.missing, choice.known], [["elvish"], true, [{value: "common", origin: {type: "rules"}}]]);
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

test("languages: those of a homebrew world are marked, until the character has something from it", () => {
	const brew = {name: "Moss Speech", source: "BRW", type: "standard"};
	const own = {
		...idx,
		languages: new Map([...idx.languages, ["moss speech|brw", brew], ["elvish|brw", {...brew, name: "Elvish"}]]),
		sourceById: new Map([...idx.sourceById, ["brw", {id: "BRW", name: "Brew World", group: "homebrew"}]]),
		backgrounds: new Map([...idx.backgrounds, ["mossling|brw", {name: "Mossling", source: "BRW", edition: "one", entries: []}]]),
	};
	const choice = (over = {}, policy = {mode: "all", list: []}) => evaluate({...char(policy), ...over}, own).choices.find(d => d.id === "origin:languages");
	const marked = c => c.options.filter(o => o.more).map(o => o.value);
	assert.deepEqual(choice().options.filter(o => o.group === "homebrew").map(o => [o.value, o.group, o.source]), [["moss speech", "homebrew", "BRW"]], "the page shows them in a part of their own");
	assert.deepEqual(marked(choice()), ["draconic", "moss speech"], "the rare ones need the DM, and a language that the core book has too is not marked");
	assert.deepEqual(choice({choices: {"origin:languages": ["moss speech", "elvish"]}}).value, ["moss speech", "elvish"], "the player can still choose it");
	assert.deepEqual(marked(choice({background: {key: "mossling|brw"}})), ["draconic"]);
	assert.deepEqual(marked(choice({}, {mode: "whitelist", list: ["TST", "BRW"]})), ["draconic"], "a party that allows the book wants its languages");
	for (let i = 1; i <= 40; i++) assert.ok(!randomChoiceValue(choice(), {}, [], n => 1 + (i * 7) % n).some(v => ["moss speech", "draconic"].includes(v)), "a random choice leaves both out");
});

test("languages: each one names its table of the rules, and whether the DM must allow it", () => {
	const own = {
		...idx,
		languages: new Map([...idx.languages, ["bark|brw", {name: "Bark", source: "BRW"}], ["root|brw", {name: "Root", source: "BRW", type: "exotic"}], ["hush|brw", {name: "Hush", source: "BRW", type: "secret"}]]),
		sourceById: new Map([...idx.sourceById, ["brw", {id: "BRW", name: "Brew World", group: "homebrew"}]]),
	};
	const options = (ruleset, grant) => {
		own.races = new Map(idx.races).set("babbler|tst", {name: "Babbler", source: "TST", size: ["M"], speed: 30, languageProficiencies: [grant], entries: []});
		const {choices} = evaluate({...char({mode: "all", list: []}), ruleset, species: {key: "babbler|tst"}}, own);
		return choices.find(c => c.id.startsWith("species") && c.labelKey === "choice.language").options;
	};
	const look = (ruleset, grant) => Object.fromEntries(options(ruleset, grant).filter(o => ["elvish", "draconic", "bark", "root", "hush"].includes(o.value)).map(o => [o.value, `${o.group}${o.ask ? " ask" : ""}${o.more ? " more" : ""}`]));
	assert.deepEqual(look("2024", {any: 1}), {bark: "homebrew more", draconic: "rare", elvish: "standard", root: "homebrew more"});
	assert.deepEqual(look("2024", {anyStandard: 1}), {bark: "homebrew more", draconic: "rare ask more", elvish: "standard", root: "homebrew more"});
	assert.deepEqual(look("2014", {any: 1}), {bark: "homebrew more", draconic: "exotic ask more", elvish: "standard", root: "homebrew more"});
	assert.deepEqual(look("2014", {anyStandard: 1}), look("2014", {any: 1}));
	assert.deepEqual(look("2024", {anyRare: 1}), {draconic: "rare", root: "homebrew more"});
});

test("languages: a book of 2024 gives no language to a 2014 character, but a 2024 character gets it", () => {
	const own = {
		...idx,
		languages: new Map([...idx.languages, ["hand sign|new", {name: "Hand Sign", source: "NEW", type: "standard"}], ["old speech|tso", {name: "Old Speech", source: "TSO", type: "standard"}]]),
		sourceById: new Map([
			...idx.sourceById,
			["new", {id: "NEW", name: "New", group: "core", edition: "2024"}], ["tso", {id: "TSO", name: "Old", group: "core", edition: "2014"}],
		]),
	};
	const now = evaluate(char({mode: "all", list: []}), own).choices.find(d => d.id === "origin:languages");
	assert.ok(now.options.some(o => o.value === "hand sign"));
	const old = {...char({mode: "all", list: []}), ruleset: "2014", species: {key: "babbler|tst"}};
	own.races = new Map(idx.races).set("babbler|tst", {name: "Babbler", source: "TST", size: ["M"], speed: 30, languageProficiencies: [{anyStandard: 1}], entries: []});
	const choice = choices => evaluate({...old, choices}, own).choices.find(d => d.id.startsWith("species") && d.labelKey === "choice.language");
	const {id, options} = choice({});
	assert.ok(!options.some(o => o.value === "hand sign"));
	assert.ok(options.some(o => o.value === "old speech"));
	own.languages.delete("old speech|tso");
	assert.ok(choice({}).options.some(o => o.value === "hand sign"), "without an older book, the new languages are better than none");
	own.languages.set("old speech|tso", {name: "Old Speech", source: "TSO", type: "standard"});
	assert.ok(choice({[id]: ["hand sign"]}).options.some(o => o.value === "hand sign"), "a language that was chosen before stays");
});
