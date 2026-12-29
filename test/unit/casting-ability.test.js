// A homebrew class or subclass with a spellcasting ability that does not exist.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {buildSheetPdf} from "../../shared/pdf/sheet-pdf.js";
import {templateFields, FIELDS} from "../../shared/pdf/sheet-fields.js";
import {officialSheetValues} from "../../shared/pdf/sheet-template.js";
import {readPdfForm} from "../../shared/pdf/pdf-form.js";
import {makeFieldsPdf} from "../fixtures/make-form-pdf.mjs";
import {computeSummary} from "../../client/src/lib/summary.js";
import {t} from "../../client/src/i18n/index.js";

const caster = (name, spellcastingAbility, more = {}) => ({
	name, source: "HB", hd: {number: 1, faces: 6}, classFeatures: [], casterProgression: "full",
	cantripProgression: [2, 2, 2], preparedSpellsProgression: [2, 3, 4], spellcastingAbility, ...more,
});
const BAD = ["Luck", "constructor", "__proto__", "toString", 7, {cha: true}, ""];

let idx;
let report;
test("load the data", async () => {
	const {dir} = await fixtureIndex();
	const data = {_meta: {sources: [{json: "HB"}], edition: "one"}, classFeature: [{name: "Way", source: "HB", className: "Brawler", classSource: "HB", level: 3, entries: ["Choose a way."]}], class: [...BAD.map((bad, i) => caster(`Odd ${i}`, bad)), caster("Loud", "Charisma"), caster("Plain", undefined), {name: "Brawler", source: "HB", hd: {number: 1, faces: 8}, classFeatures: [{classFeature: "Way|Brawler|HB|3", gainSubclassFeature: true}]}, caster("Bard Like", "cha")], subclass: [
		{name: "Odd Way", shortName: "Odd Way", source: "HB", className: "Brawler", classSource: "HB", subclassFeatures: [], casterProgression: "1/3", cantripProgression: [2, 2, 2], preparedSpellsProgression: [2, 3, 4], spellcastingAbility: "luck"},
	]};
	const res = await buildCompendium(new DataLoader({dir}), [{id: "b1", name: "Brew", data}], () => {});
	report = res.report.brews.b1;
	idx = createIndex(JSON.parse(res.json));
});

const make = (...classes) => {
	const char = {
		...newCharacter({ruleset: "2024", name: "Odd"}), levels: classes.map(c => ({class: `${c}|hb`, hp: 4})),
		abilities: {method: "manual", base: {str: 10, dex: 10, con: 10, int: 14, wis: 10, cha: 16}, rolled: null},
	};
	return {char, result: evaluate(char, idx)};
};

test("the data check names each class and subclass", () => {
	const rows = report.rows.filter(r => r.field === "spellcastingAbility");
	const named = rows.flatMap(r => r.names).sort();
	assert.deepEqual(named, [...BAD.map((_, i) => `Odd ${i}`), "Odd Way"].sort());
	assert.ok(rows.every(r => r.code === "value"));
});

test("an ability that the data writes in full counts", () => {
	const [block] = make("loud").result.sheet.spellcasting.classes;
	assert.deepEqual([block.ability, block.dc, block.attack], ["cha", 13, 5]);
});

test("a class without the field keeps Intelligence, as before", () => {
	const [block] = make("plain").result.sheet.spellcasting.classes;
	assert.deepEqual([block.ability, block.dc], ["int", 12]);
});

test("an unknown ability gives no save DC and no spell attack, and no error", async () => {
	const form = await readPdfForm(makeFieldsPdf(templateFields()));
	for (const name of [...BAD.map((_, i) => `odd ${i}`)]) {
		const {char, result} = make(name);
		const [block] = result.sheet.spellcasting.classes;
		assert.deepEqual([block.ability, block.dc, block.attack, block.attackDice], [null, null, null, undefined], name);
		assert.ok(block.pools.length, "the class still has its spells");
		assert.doesNotMatch(JSON.stringify(result), /NaN/);
		const actor = exportFoundryActor(char, result, idx);
		assert.equal(actor.system.attributes.spellcasting, "");
		assert.doesNotMatch(JSON.stringify(actor), /NaN|constructor|__proto__|toString|luck/i);
		assert.equal(computeSummary(result, char).spellDc, null);
		assert.doesNotMatch(Buffer.from(buildSheetPdf({char, result, idx, t})).toString("latin1"), /NaN|undefined/);
		const {values} = officialSheetValues({char, result, idx, t, form});
		for (const field of [FIELDS.spellAbility, FIELDS.spellModifier, FIELDS.spellDc, FIELDS.spellAttack]) assert.equal(values[field]?.text, "", field);
	}
});

test("a subclass with an unknown ability gives no numbers", () => {
	const char = {...make("brawler", "brawler", "brawler").char, subclasses: {"brawler|hb": "brawler|hb|odd way|hb"}};
	const [block] = evaluate(char, idx).sheet.spellcasting.classes;
	assert.deepEqual([block.ability, block.dc], [null, null]);
});

test("with a second class, the party sees the DC of the class that has one", () => {
	const {char, result} = make("odd 0", "bard like");
	assert.equal(computeSummary(result, char).spellDc, 13);
	assert.equal(exportFoundryActor(char, result, idx).system.attributes.spellcasting, "cha");
});
