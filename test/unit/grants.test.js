// The collectors for proficiencies, defenses, senses and speeds, and what they read from an entry of the data.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {collectorsFor} from "../helpers/collectors.mjs";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const origin = {type: "feat", name: "Gift"};
const collected = (ent, {choices = {}} = {}) => {
	const all = collectorsFor({ruleset: "2014", choices}, idx);
	all.grants.add(ent, "gift", origin);
	return all;
};

test("the names of a grant are proficiencies at once, and its Choices give what the player picked", () => {
	const skillProficiencies = [{arcana: true, choose: {from: ["stealth", "insight"], count: 1}, any: 1}];
	const {proficiencies, decisions} = collected({skillProficiencies, armorProficiencies: [{shields: true}]}, {choices: {"gift:skill:0": ["insight"], "gift:skill:1": ["history"]}});
	assert.deepEqual([[...proficiencies.skills], [...proficiencies.armor]], [[["arcana", 1], ["insight", 1], ["history", 1]], ["shield"]]);
	assert.deepEqual(decisions.choices.map(c => [c.id, c.labelKey, c.missing]), [["gift:skill:0", "choice.skills", false], ["gift:skill:1", "choice.skills", false]]);
});

test("of several alternatives, only the chosen one counts", () => {
	const toolProficiencies = [{"smith's tools": true}, {anyMusicalInstrument: 1}];
	const open = collected({toolProficiencies});
	assert.deepEqual([[...open.proficiencies.tools], open.decisions.choices.map(c => c.id)], [[], ["gift:tool:alt"]]);
	const first = collected({toolProficiencies}, {choices: {"gift:tool:alt": 0}});
	assert.deepEqual([[...first.proficiencies.tools], first.decisions.choices.length], [["smith's tools"], 1]);
	const second = collected({toolProficiencies}, {choices: {"gift:tool:alt": 1}});
	assert.deepEqual(second.decisions.choices.map(c => [c.id, c.labelKey]), [["gift:tool:alt", "choice.tool.alt"], ["gift:tool:0", "choice.tool"]]);
});

test("keys that name no proficiency give nothing", () => {
	const ent = {weaponProficiencies: [{any: true, other: true, martial: true, longbows: true}], savingThrowProficiencies: [{dex: true, luck: true}]};
	const {proficiencies} = collected(ent);
	assert.deepEqual([[...proficiencies.weapons], [...proficiencies.weaponNames], [...proficiencies.saves]], [["martial"], ["longbow"], ["dex"]]);
});

test("a weapon filter with only categories gives the categories, and one that says nothing gives nothing", () => {
	const of = fromFilter => {
		const {proficiencies} = collected({weaponProficiencies: [{all: {fromFilter}}]});
		return [[...proficiencies.weapons], proficiencies.weaponFilters.length];
	};
	assert.deepEqual([of("type=martial weapon"), of("type=martial weapon|property=finesse"), of("type=odd weapon")], [[["martial"], 0], [[], 1], [[], 0]]);
});

test("Expertise needs a named skill, or it waits for the player", () => {
	const {proficiencies} = collected({expertise: [{arcana: true, anyProficientSkill: 2}]});
	assert.deepEqual([[...proficiencies.skills], proficiencies.expertise], [[["arcana", 2]], [{count: 2, origin}]]);
	proficiencies.addSkill("arcana");
	assert.equal(proficiencies.skills.get("arcana"), 2);
});

test("a Choice marks what the character has from somewhere else", () => {
	const {proficiencies, decisions, grants} = collected({languageProficiencies: [{elvish: true}]}, {choices: {"gift:stl:0": ["skill:arcana"]}});
	grants.add({skillProficiencies: [{arcana: true, choose: {from: ["arcana", "history"]}}]}, "other", {type: "class", name: "Sage"});
	grants.add({skillToolLanguageProficiencies: [{choose: [{from: ["anySkill"]}]}]}, "gift", origin);
	proficiencies.markKnown(decisions.choices);
	const [first, second] = decisions.choices;
	assert.deepEqual([first.known, first.twice], [[{value: "arcana", origin: {type: "class", name: "Sage"}}], undefined]);
	assert.deepEqual(second.twice, [{value: "skill:arcana", origin: {type: "class", name: "Sage"}}]);
});

test("resistances and immunities are names or Choices, and each kind has ids of its own", () => {
	const some = [{choose: {from: ["fire", "Cold"]}}];
	const {values, decisions} = collected({resist: ["Acid", ...some], immune: some, conditionImmune: ["Charmed"]}, {choices: {"gift:imm:resist:0": ["cold"]}});
	assert.deepEqual([[...values.resist], [...values.immune], [...values.conditionImmune]], [["acid"], ["cold"], ["charmed"]]);
	assert.deepEqual(decisions.choices.map(c => c.id), ["gift:resist:1", "gift:imm:resist:0"]);
});

test("the widest range of a sense counts, and a bonus comes on top of it", () => {
	const {values} = collected({darkvision: 60, senses: [{Blindsight: 10}, {darkvision: 30}], bonusSenses: [{darkvision: 60}]});
	assert.deepEqual([...values.senses], [["darkvision", 120], ["blindsight", 10]]);
});

test("the speeds of a species have only known kinds and always a walking speed", () => {
	const {values} = collected({});
	const speedOf = speed => {
		values.setSpeeds(speed);
		return values.speed;
	};
	assert.deepEqual([speedOf(25), speedOf({fly: true, swim: {number: 20}, canHover: true})], [{walk: 25}, {walk: 30, fly: "walk", swim: 20}]);
	values.addSpeedLikeWalking("swim");
	values.addSpeedLikeWalking("climb");
	assert.deepEqual(values.speed, {walk: 30, fly: "walk", swim: 20, climb: "walk"});
});

test("a text gives its values once, and a field of the data counts before it", () => {
	const {values} = collected({});
	const ent = {name: "Scales", entries: ["You have resistance to fire damage. You have darkvision with a range of 60 feet."]};
	values.addFromText({...ent, resist: ["cold"], darkvision: 30}, "a|b");
	assert.deepEqual([[...values.resist], [...values.senses]], [[], []]);
	values.addFromText(ent, "a|b");
	assert.deepEqual([[...values.resist], [...values.senses]], [["fire"], [["darkvision", 60]]]);
	values.resist.clear();
	values.addFromText(ent, "a|b");
	assert.deepEqual([...values.resist], []);
});

test("the buttons between alternatives start with a capital letter", () => {
	const toolProficiencies = [{anyArtisansTool: 1}, {anyMusicalInstrument: 1}];
	const [alt] = collected({toolProficiencies}).decisions.choices;
	assert.deepEqual(alt.options.map(o => o.label), ["One artisan's tool", "One musical instrument"]);
});
