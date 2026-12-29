// The resistances and immunities on the official sheet, and long proficiencies in the PDF of the app.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {makeFieldsPdf} from "../fixtures/make-form-pdf.mjs";
import {fighter} from "../helpers/sheet-characters.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {readPdfForm} from "../../shared/pdf/pdf-form.js";
import {FIELDS, templateFields} from "../../shared/pdf/sheet-fields.js";
import {fillOfficialSheet, officialSheetValues} from "../../shared/pdf/sheet-template.js";
import {buildSheetPdf} from "../../shared/pdf/sheet-pdf.js";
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

/** The class of a hero whose only weapon proficiency is this one, and the text of the PDF without the line breaks. */
function withWeapons (weaponProficiencies) {
	const own = {...idx, classes: new Map(idx.classes)};
	const cls = idx.classes.get("fighter|tst");
	own.classes.set("fighter|tst", {...cls, startingProficiencies: {...cls.startingProficiencies, weaponProficiencies}});
	const char = {...fighter(), inventory: []};
	const result = evaluate(char, own);
	const pdf = Buffer.from(buildSheetPdf({char, result, idx: own, t})).toString("latin1");
	const text = [...pdf.matchAll(/\(([^()]*)\) Tj/g)].map(m => m[1].replace(/\\(\d{3})/g, (_, code) => String.fromCharCode(parseInt(code, 8))).trim()).join(" ");
	return {char, own, result, text};
}

const FILTER = {all: {fromFilter: "type=simple weapon;martial weapon|property=ammunition;finesse;two-handed"}};
const NAMED = "Simple and Martial Weapons (Ammunition or Finesse or Two-handed)";

test("a long weapon proficiency is complete in the PDF and on the official sheet", async () => {
	const {char, own, result, text} = withWeapons([FILTER]);
	assert.ok(text.includes(NAMED), text);
	const {values} = officialSheetValues({char, result, idx: own, t, form: await readPdfForm(template())});
	assert.ok(values[FIELDS.weaponProficiencies].text.includes(NAMED), values[FIELDS.weaponProficiencies].text);
});

test("a proficiency from untrusted data still has a limit", () => {
	const longest = (part, text) => Math.max(...[...text.matchAll(new RegExp(`${part}+`, "g"))].map(m => m[0].length));
	const {char, own, result} = withWeapons([]);
	const names = ["q".repeat(5000)];
	const pdf = Buffer.from(buildSheetPdf({char, idx: own, t, result: {...result, sheet: {...result.sheet, proficiencies: {...result.sheet.proficiencies, weaponNames: names, tools: ["zz".repeat(5000)]}}}})).toString("latin1");
	assert.ok(pdf.split("q").length <= 161, "weapons");
	assert.ok(longest("z", pdf) <= 40, "tools");
});
