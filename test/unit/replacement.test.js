// The same fixed skill or tool from two places. The 2014 rules give another one instead, the 2024 rules do not.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {fill, open, pick} from "../../shared/engine/decisions.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {stepOf} from "../../client/src/lib/builder-steps.js";

let idx;
before(async () => {
	const base = (await fixtureIndex()).idx;
	const fighter = base.classes.get("fighter|tst");
	const thief = {
		...base.classes.get("barbarian|ts1"), name: "Thief",
		startingProficiencies: {toolProficiencies: [{"thieves' tools": true}], skills: [{choose: {from: ["stealth", "arcana"], count: 1}}]},
	};
	const tinker = {...thief, name: "Tinker", startingProficiencies: {tools: ["{@item thieves' tools|TST}"]}};
	const species = (name, over) => [`${name.toLowerCase()}|hbw`, {name, source: "HBW", size: ["M"], speed: 30, entries: [], ...over}];
	const background = (name, over) => [`${name.toLowerCase()}|hbw`, {name, source: "HBW", entries: [], ...over}];
	const tool = (name, type) => [`${name.toLowerCase()}|hbw`, {name, source: "HBW", type, rarity: "none", entries: []}];
	idx = {
		...base,
		items: new Map([...base.items, tool("Thieves' Tools", "T"), tool("Moss Brushes", "AT"), tool("Reed Horn", "INS")]),
		races: new Map([...base.races,
			species("Scholarling", {skillProficiencies: [{history: true}]}),
			species("Pickling", {skillProficiencies: [{choose: {from: ["history", "arcana"]}}]}),
			species("Toolling", {toolProficiencies: [{"thieves' tools": true}]})]),
		backgrounds: new Map([...base.backgrounds,
			background("Burglar", {skillProficiencies: [{stealth: true}], toolProficiencies: [{"thieves' tools": true}]})]),
		classes: new Map([...base.classes, ["thief|ts1", thief], ["tinker|ts1", tinker],
			["knower|tst", {...fighter, name: "Knower", startingProficiencies: {skills: [{history: true}]}}]]),
	};
});

const hero = (species, background, {ruleset = "2014", cls = "barbarian|ts1", choices = {}} = {}) => ({
	...newCharacter({ruleset, name: "A"}), species: {key: species}, background: {key: background}, levels: [{class: cls, hp: null}], choices,
});
const replacements = res => res.choices.filter(c => c.id.startsWith("replace:"));
const notes = res => res.warnings.filter(w => w.key === "warn.sameTwice").map(w => w.params);

test("2014: a species and a background with the same skill open a replacement in the step of the background", () => {
	const [choice, ...more] = replacements(evaluate(hero("scholarling|hbw", "clerk|ts1"), idx));
	assert.equal(more.length, 0);
	assert.deepEqual([choice.id, choice.missing, stepOf(choice)], ["replace:skill:history", true, "background"]);
	assert.deepEqual(choice.params, {name: "History", count: 1});
	assert.deepEqual(choice.replaces.map(o => o.name), ["Scholarling", "Clerk"]);
	assert.ok(choice.options.length > 10, "any skill");
	assert.deepEqual(choice.known.map(k => k.value).sort(), ["history", "investigation"], "what the character has gives nothing");
});

test("2014: the answer is a proficiency", () => {
	const res = evaluate(hero("scholarling|hbw", "clerk|ts1", {choices: {"replace:skill:history": ["stealth"]}}), idx);
	assert.equal(replacements(res)[0].missing, false);
	assert.deepEqual(["history", "investigation", "stealth"].map(s => res.sheet.skills[s].prof), [1, 1, 1]);
	assert.ok(!res.choices.some(c => c.twice), "nothing is there twice");
});

test("2014: a tool of the background and of the class opens a replacement, also from the list of texts", () => {
	for (const cls of ["thief|ts1", "tinker|ts1"]) {
		const [choice] = replacements(evaluate(hero("oldling|ts1", "burglar|hbw", {cls}), idx));
		assert.equal(choice.id, "replace:tool:thieves-tools", cls);
		assert.ok(!choice.options.some(o => o.value === "stealth"), "a tool for a tool");
		assert.deepEqual(choice.options.map(o => o.value), ["moss brushes", "reed horn", "thieves' tools"]);
		assert.deepEqual(choice.known.map(k => k.value), ["thieves' tools"]);
	}
	const three = evaluate(hero("toolling|hbw", "burglar|hbw", {cls: "thief|ts1"}), idx);
	assert.equal(replacements(three)[0].count, 2, "three places give two others");
});

test("2014: a species and a class without the background stand in the step of the species", () => {
	const [choice] = replacements(evaluate(hero("toolling|hbw", "clerk|ts1", {cls: "thief|ts1"}), idx));
	assert.equal(stepOf(choice), "species");
});

test("2014: a skill that the player chooses needs no replacement, and a later class gives none", () => {
	const picked = evaluate(hero("pickling|hbw", "clerk|ts1", {choices: {"species:skill:0": ["history"]}}), idx);
	assert.equal(replacements(picked).length, 0);
	const later = hero("oldling|ts1", "burglar|hbw");
	later.levels.push({class: "thief|ts1", hp: null});
	assert.equal(replacements(evaluate(later, idx)).length, 0);
});

test("2014: the random answer is something new, and another background removes it", () => {
	const {char, result} = fill(hero("scholarling|hbw", "clerk|ts1"), idx, {rand: () => 1});
	assert.equal(open(result).filter(d => d.id.startsWith("replace:")).length, 0);
	const [value] = char.choices["replace:skill:history"];
	assert.ok(!["history", "investigation"].includes(value));
	assert.equal(pick(char, idx, "background", "burglar|hbw").char.choices["replace:skill:history"], undefined);
});

test("2024: the same skill twice is a note and no decision", () => {
	const res = evaluate(hero("scholarling|hbw", "clerk|ts1", {ruleset: "2024", cls: "fighter|tst"}), idx);
	assert.equal(replacements(res).length, 0);
	assert.deepEqual(notes(res), [{name: "History", places: "Scholarling, Clerk"}]);
	assert.deepEqual(notes(evaluate(hero("scholarling|hbw", "clerk|ts1"), idx)), [], "2014 has the decision instead");
	assert.deepEqual(notes(evaluate(hero("testling|tst", "sentinel|tst", {ruleset: "2024", cls: "fighter|tst"}), idx)), []);
});
