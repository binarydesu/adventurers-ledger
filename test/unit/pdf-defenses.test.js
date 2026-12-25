// The resistances and immunities on the official sheet, and long proficiencies in the PDF of the app.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers.mjs";
import {makeFieldsPdf} from "../fixtures/make-form-pdf.mjs";
import {fighter} from "../sheet-characters.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {readPdfForm} from "../../shared/pdf-form.js";
import {FIELDS, templateFields, fillOfficialSheet, officialSheetValues} from "../../shared/sheet-template.js";
import {t} from "../../client/src/i18n/index.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const template = () => makeFieldsPdf(templateFields());
const DEFENSES = {resist: ["cold", "fire"], immune: ["acid"], conditionImmune: ["poisoned"]};
const traitsOf = async (sheet, features = null) => {
	const char = fighter();
	const result = evaluate(char, idx);
	const {values, left} = officialSheetValues({char, result: {...result, features: features || result.features, sheet: {...result.sheet, ...sheet}}, idx, t, form: await readPdfForm(template())});
	return {text: values[FIELDS.speciesTraits].text, left};
};

test("official sheet: one line for the resistances and one for the immunities, above the species traits", async () => {
	const plain = await traitsOf({});
	assert.match(plain.text, /^Testling Grit: /);
	const {text, left} = await traitsOf(DEFENSES);
	assert.equal(text, `Resistances: Cold, Fire\nImmunities: Acid, Poisoned\n${plain.text}`);
	assert.equal(left.features, false);
	assert.equal((await traitsOf({resist: ["cold"]})).text, `Resistances: Cold\n${plain.text}`);
	assert.equal((await traitsOf({conditionImmune: ["poisoned"]})).text, `Immunities: Poisoned\n${plain.text}`);
});

test("official sheet: the filled file has both lines", async () => {
	const char = {...fighter(), customDefenses: [{id: "r", kind: "resist", value: "cold", note: null}, {id: "i", kind: "immune", value: "acid", note: null}]};
	const {bytes} = await fillOfficialSheet({template: template(), char, result: evaluate(char, idx), idx, t});
	const value = (await readPdfForm(bytes)).fields.find(f => f.name === FIELDS.speciesTraits).value;
	assert.match(value, /^Resistances: Cold\s+Immunities: Acid\s+Testling Grit/);
});

test("official sheet: with many traits, the lines stay and the app says that something has no place", async () => {
	const many = Array.from({length: 90}, (_, i) => ({name: `Trait ${i}`, entries: ["A test."], origin: {type: "species"}}));
	const {text, left} = await traitsOf(DEFENSES, many);
	assert.match(text, /^Resistances: Cold, Fire\nImmunities: Acid, Poisoned\nTrait 0\n/);
	assert.equal(left.features, true);
});

test("official sheet: broken lists change nothing", async () => {
	const plain = await traitsOf({});
	for (const bad of [null, 7, {}, "cold", [null, 7]]) {
		const {text} = await traitsOf({resist: bad, immune: bad, conditionImmune: bad});
		assert.ok(text.endsWith(plain.text), JSON.stringify(bad));
	}
});
