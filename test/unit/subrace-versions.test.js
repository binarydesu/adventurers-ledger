// A subrace of the data can have versions of its own, such as the colors of a dragon or one of several traits.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {buildSpecies} from "../../server/data/species-lists.js";
import {newCharacter} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";

const trait = (name, ...entries) => ({type: "entries", name, entries});
const swap = (name, ...entries) => ({mode: "replaceArr", replace: "Ancestry", items: trait(name, ...entries)});
const color = (name, resist) => ({_variables: {name, resist}, resist: [resist]});

function species (edition) {
	const races = [
		{name: "Newtling", source: "TST", edition, size: ["M"], speed: 30, entries: [trait("Ancestry", "Choose a color.")]},
		{name: "Coastling", source: "TST", edition, size: ["M"], speed: 30, skillProficiencies: [{any: 2}], entries: [trait("Ancestry", "You have two skills.")]},
	];
	const subraces = [
		// Without a name: the usual kind of the species. Its versions have the full name.
		{source: "TST", raceName: "Newtling", raceSource: "TST", resist: [{choose: {from: ["fire", "cold"]}}], _versions: [{
			_abstract: {name: "Newtling ({{name}})", source: "TST", _mod: {entries: swap("Ancestry ({{name}})", "You resist {{resist}} damage.")}},
			_implementations: [color("Red", "fire"), color("White", "cold")],
		}]},
		{name: "Pale", source: "TST", raceName: "Newtling", raceSource: "TST", darkvision: 60, entries: [trait("Pale Skin", "You are pale.")]},
		// The versions name only their own part, and take the skills away.
		{name: "Shore Folk", source: "TST", raceName: "Coastling", raceSource: "TST", entries: [trait("Choice", "Choose one.")], _versions: [
			{name: "Shore Folk; Skills", source: "TST"},
			{name: "Shore Folk; Swimmer", source: "TST", speed: {walk: 30, swim: 30}, skillProficiencies: null, overwrite: {skillProficiencies: true}},
		]},
	];
	return buildSpecies(races, subraces, {markLike: child => child, warnings: []});
}

async function sheetOf (ruleset, key, choices = {}) {
	const {res} = await fixtureIndex();
	const bundle = JSON.parse(res.json);
	const {race, subrace} = species(ruleset === "2024" ? "one" : "classic");
	const idx = createIndex({...bundle, race: [...bundle.race, ...race], subrace: [...bundle.subrace, ...subrace]});
	const char = {...newCharacter({ruleset, name: "A"}), species: {key}, levels: [{class: ruleset === "2024" ? "fighter|tst" : "barbarian|ts1", hp: null}], choices};
	const {choices: all, sheet} = evaluate(char, idx);
	return {sheet, open: all.filter(c => c.id.startsWith("species:") && c.missing).map(c => c.id), version: all.find(c => c.id === "species:version")};
}

for (const ruleset of ["2014", "2024"]) {
	test(`versions of a subrace (${ruleset}): the player picks one, and gets what it gives`, async () => {
		const SUB = {"species:subrace": "newtling|tst"};
		// The ones of the usual kind count while the subrace is open, so a character from before the new subraces keeps its color.
		const before = await sheetOf(ruleset, "newtling|tst");
		assert.deepEqual(before.open, ["species:subrace", "species:version"]);
		const early = await sheetOf(ruleset, "newtling|tst", {"species:version": "newtling (white)|tst"});
		assert.deepEqual([early.open, early.sheet.resist], [["species:subrace"], ["cold"]]);
		const {open, version} = await sheetOf(ruleset, "newtling|tst", SUB);
		assert.deepEqual([open, version.options.map(o => o.label)], [["species:version"], ["Red", "White"]], "one question, not a second one for the resistance");
		const white = await sheetOf(ruleset, "newtling|tst", {...SUB, "species:version": "newtling (white)|tst"});
		assert.deepEqual([white.open, white.sheet.resist, white.sheet.species.name], [[], ["cold"], "Newtling (White)"]);
		// A character from before this decision keeps its answer.
		const old = await sheetOf(ruleset, "newtling|tst", {...SUB, "species:resist:0": ["fire"]});
		assert.deepEqual([old.open, old.sheet.resist], [[], ["fire"]]);
	});

	test(`versions of a subrace (${ruleset}): another subrace does not offer them`, async () => {
		const pale = await sheetOf(ruleset, "newtling|tst", {"species:subrace": "newtling (pale)|tst"});
		assert.deepEqual([pale.open, pale.version, pale.sheet.senses.darkvision], [[], undefined, 60]);
	});

	test(`versions of a subrace (${ruleset}): a version replaces what the species gives`, async () => {
		const SUB = {"species:subrace": "coastling (shore folk)|tst"};
		const {open, version} = await sheetOf(ruleset, "coastling|tst", SUB);
		assert.deepEqual([open, version.options.map(o => o.label)], [["species:version"], ["Skills", "Swimmer"]]);
		const swimmer = await sheetOf(ruleset, "coastling|tst", {...SUB, "species:version": "coastling (shore folk; swimmer)|tst"});
		assert.deepEqual([swimmer.open, swimmer.sheet.speed.swim], [[], 30]);
		const skills = await sheetOf(ruleset, "coastling|tst", {...SUB, "species:version": "coastling (shore folk; skills)|tst"});
		assert.deepEqual([skills.open, skills.sheet.speed.swim], [["species:skill:0"], undefined]);
	});
}
