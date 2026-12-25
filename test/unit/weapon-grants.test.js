// What the player sees of a weapon filter in the data: the text among the proficiencies, and the weapons of a choice.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {exportFoundryActor} from "../../shared/foundry.js";
import {buildSheetPdf} from "../../shared/sheet-pdf.js";
import {officialSheetValues, FIELDS} from "../../shared/sheet-template.js";
import {t} from "../../client/src/i18n/index.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
	Object.freeze(Object.prototype); // as the server does
});

/** Level 1 of a class that has only the given weapon proficiencies. */
function hero (weaponProficiencies, fields = {}) {
	const wizard = idx.classes.get("wizard|tst");
	wizard.startingProficiencies = {...wizard.startingProficiencies, weaponProficiencies};
	const char = {...newCharacter({name: "Try", ruleset: "2024"}), levels: [{class: "wizard|tst", hp: null}], ...fields};
	return {char, ...evaluate(char, idx)};
}
/** The weapon proficiencies as the sheet, the print view and the PDF list them. */
const named = weaponProficiencies => {
	const {weapons, weaponNames} = hero(weaponProficiencies).sheet.proficiencies;
	return [...weapons, ...weaponNames];
};

test("a filter stands among the weapon proficiencies with its category and its properties", () => {
	assert.deepEqual(named([{simple: true, all: {fromFilter: "type=martial weapon|property=light;finesse"}}]), ["simple", "Martial weapons (Finesse or Light)"]);
	assert.deepEqual(named([{simple: true, all: {fromFilter: "type=martial weapon|property=light"}}]), ["simple", "Martial weapons (Light)"]);
	assert.deepEqual(named([{all: {fromFilter: "type=simple weapon;martial weapon|property=light"}}]), ["Simple and martial weapons (Light)"]);
	assert.deepEqual(named([{all: {fromFilter: "property=two-handed"}}]), ["Weapons (Two-handed)"]);
});

test("a filter that has only categories is the same as these categories", () => {
	assert.deepEqual(named([{all: {fromFilter: "type=martial weapon|miscellaneous=mundane"}}]), ["martial"]);
});

test("an either-or choice names the weapons of a filter", () => {
	const {choices} = hero([{simple: true}, {all: {fromFilter: "type=martial weapon|property=light"}}]);
	assert.deepEqual(choices.find(c => c.id.endsWith(":weapon:alt")).options.map(o => o.label), ["Simple", "Martial weapons (Light)"]);
});

test("an empty value in a filter does not change the text", () => {
	assert.deepEqual(named([{all: {fromFilter: "type=martial weapon|property=;light;light"}}]), ["Martial weapons (Light)"]);
});

test("a class without a filter, or with one that gives nothing, names only the other weapons", () => {
	assert.deepEqual(named([{simple: true, "longsword|tst": true}]), ["simple", "longsword"]);
	assert.deepEqual(named([{simple: true, all: {fromFilter: "type=exotic weapon|property=light"}}]), ["simple"]);
});

test("the PDF, the official sheet and the Foundry export name the weapons of a filter", () => {
	const {char, ...result} = hero([{simple: true, all: {fromFilter: "type=martial weapon|property=light;finesse"}}]);
	const text = /Simple, Martial Weapons \(Finesse or Light\)/;
	const pdf = Buffer.from(buildSheetPdf({char, result, idx, t})).toString("latin1");
	// A line that is too long goes on in the next string.
	assert.match([...pdf.matchAll(/\(([^()]*)\) Tj/g)].map(m => m[1].replace(/\\(\d{3})/g, (_, code) => String.fromCharCode(parseInt(code, 8)))).join(" "), text);
	assert.match(JSON.stringify(officialSheetValues({char, result, idx, t}).values[FIELDS.weaponProficiencies]), text);
	const {weaponProf} = exportFoundryActor(char, result, idx).system.traits;
	assert.deepEqual([weaponProf.value, weaponProf.custom], [["sim"], "Martial weapons (Finesse or Light)"]);
});
