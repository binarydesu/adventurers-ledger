import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {answer} from "../../shared/engine/decisions.js";
import {otherLanguages} from "../../shared/engine/other-languages.js";
import {newCharacter} from "../../shared/character.js";

// 5etools says only "other" for a language that has no field. The name stands in the text. All texts here are invented.

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const trait = sentence => [{type: "entries", name: "Languages", entries: [sentence]}];
const species = (languageProficiencies, sentence) => ({name: "Reedkin", source: "TST", size: ["M"], speed: 30, languageProficiencies, entries: trait(sentence)});
const line = text => ({type: "list", items: [{type: "item", name: "Languages:", entry: text}]});

function setup (ruleset, {race, background, choices = {}}) {
	const own = {...idx, races: new Map(idx.races), backgrounds: new Map(idx.backgrounds)};
	if (race) own.races.set("reedkin|tst", race);
	if (background) own.backgrounds.set("ferrier|tst", background);
	const char = {
		...newCharacter({ruleset, sourcePolicy: {mode: "all", list: []}}),
		species: {key: race ? "reedkin|tst" : "testling|tst"},
		background: {key: background ? "ferrier|tst" : "sentinel|tst"},
		levels: [{class: "fighter|tst", hp: null}],
		choices,
	};
	return {char, own, result: evaluate(char, own)};
}
const languages = result => result.sheet.proficiencies.languages;
const pickOf = (result, prefix) => result.choices.find(c => c.type === "pick" && c.labelKey === "choice.language" && c.id.startsWith(prefix));

test("other languages: the text gives the names that the fields do not have", () => {
	const names = (fields, sentence) => otherLanguages({languageProficiencies: [fields], entries: trait(sentence)});
	assert.deepEqual(names({common: true, other: true}, "You can speak, read, and write Common and Reedish."), ["Reedish"]);
	assert.deepEqual(names({common: true, choose: {from: ["elvish", "other"]}}, "You can speak, read, and write Common and your choice of Elvish or Deep Marsh."), ["Deep Marsh"]);
	assert.deepEqual(names({common: true, other: true, anyStandard: 1}, "You can speak, read, and write Common, Reedish, and one other language of your choice."), ["Reedish"]);
	assert.deepEqual(names({common: true, other: true}, "You can speak, read, and write {@language Common Pidgin|TST|Common} (if it exists) and {@language Reedish|TST}. The Reedish language is old."), ["Reedish"]);
	assert.deepEqual(names({common: true, other: true}, "You can speak, read, and write Common, and communicate in the silent signs of the reeds."), []);
});

for (const ruleset of ["2014", "2024"]) {
	test(`other languages (${ruleset}): a fixed one stands on the sheet with its name`, () => {
		const race = species([{common: true, other: true}], "You can speak, read, and write Common and Reedish.");
		assert.ok(languages(setup(ruleset, {race}).result).includes("reedish"));
	});

	test(`other languages (${ruleset}): a choice of a species shows the name, and an old Answer "other" still counts`, () => {
		const race = species([{common: true, choose: {from: ["elvish", "other"]}}], "You can speak, read, and write Common and your choice of Elvish or Reedish.");
		const open = pickOf(setup(ruleset, {race}).result, "species:");
		assert.deepEqual(open.options.map(o => o.label), ["Elvish", "Reedish"]);
		for (const stored of ["other", "reedish"]) {
			const {result} = setup(ruleset, {race, choices: {[open.id]: [stored]}});
			assert.deepEqual(pickOf(result, "species:").value, ["reedish"]);
			assert.ok(languages(result).includes("reedish") && !languages(result).includes("other"));
		}
	});

	test(`other languages (${ruleset}): a choice of a background shows the name`, () => {
		const background = {
			name: "Ferrier", source: "TST", languageProficiencies: [{choose: {from: ["giant", "other"]}}],
			entries: [line("Choose one of Giant or Reedish")],
		};
		const {result} = setup(ruleset, {background});
		assert.deepEqual(pickOf(result, "bg:").options.map(o => o.label), ["Giant", "Reedish"]);
	});

	test(`other languages (${ruleset}): without a readable name, the player can write it`, () => {
		const race = species([{common: true, other: true}], "You can speak, read, and write Common, and communicate in the silent signs of the reeds.");
		const {char, own, result} = setup(ruleset, {race});
		assert.ok(languages(result).includes("another language (reedkin)"));
		const field = result.choices.find(c => c.type === "name");
		assert.equal(field.missing, false);
		const named = answer(char, own, field.id, "Reed Signs").result;
		assert.ok(languages(named).includes("reed signs"));
		assert.ok(!languages(named).includes("another language (reedkin)"));
	});

	test(`other languages (${ruleset}): an option without a readable name asks for one`, () => {
		const race = species([{common: true, choose: {from: ["elvish", "other"]}}], "You can speak, read, and write Common and one more tongue.");
		const open = pickOf(setup(ruleset, {race}).result, "species:");
		assert.deepEqual(open.options.map(o => [o.value, o.labelKey]), [["elvish", undefined], ["other", "choice.otherLanguage"]]);
		const picked = setup(ruleset, {race, choices: {[open.id]: ["other"]}});
		const field = picked.result.choices.find(c => c.type === "name");
		assert.ok(languages(answer(picked.char, picked.own, field.id, "Reed Signs").result).includes("reed signs"));
		assert.ok(!setup(ruleset, {race, choices: {[open.id]: ["elvish"]}}).result.choices.some(c => c.type === "name"));
	});
}
