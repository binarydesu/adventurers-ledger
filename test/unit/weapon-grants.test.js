// What the player sees of a weapon filter in the data: the text among the proficiencies, and the weapons of a choice.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {buildSheetPdf} from "../../shared/pdf/sheet-pdf.js";
import {FIELDS} from "../../shared/pdf/sheet-fields.js";
import {officialSheetValues} from "../../shared/pdf/sheet-template.js";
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

/** The weapons of a choice from a filter. `picked` is the stored Answer. */
function choice (fromFilter, picked) {
	const add = (name, type, weaponCategory, property) => idx.baseitems.set(`${name}|tst`, {...idx.baseitems.get("longsword|tst"), name, type, weaponCategory, property});
	add("w plain", "M", "martial", []);
	add("w light", "M", "martial", ["L|TST"]);
	add("w great", "M", "martial", ["H|TST", "2H|TST"]);
	add("w bow", "R", "martial", ["A|TST", "2H|TST"]);
	add("w pistol", "R", "martial", ["L|TST", "LD|TST"]);
	add("w club", "M", "simple", ["L|TST"]);
	const given = [{choose: {fromFilter, count: 1}}];
	const {id} = hero(given).choices.find(c => c.id.includes(":weapon:"));
	const result = hero(given, picked ? {choices: {[id]: [picked]}} : {});
	const found = result.choices.find(c => c.id === id);
	return {...found, result, offered: found.options.map(o => o.value).filter(n => n.startsWith("w ")).map(n => n.slice(2))};
}
const offered = fromFilter => choice(fromFilter).offered;

test("a choice offers only the weapons that have one of the properties", () => {
	assert.deepEqual(offered("type=martial weapon|property=light"), ["light", "pistol"]);
	assert.deepEqual(offered("type=martial weapon|property=light;heavy"), ["great", "light", "pistol"]);
	assert.deepEqual(offered("type=martial weapon"), ["bow", "great", "light", "pistol", "plain"], "no property: as before");
});

test("a property with ! takes its weapons out of a choice", () => {
	assert.deepEqual(offered("type=martial weapon|property=!two-handed"), ["light", "pistol", "plain"]);
	assert.deepEqual(offered("type=martial weapon|property=!heavy;!loading"), ["bow", "light", "plain"]);
	assert.deepEqual(offered("type=martial weapon|property=light;!loading"), ["light"]);
});

test("a choice of melee weapons has no ranged weapon, and the other way round", () => {
	assert.deepEqual(offered("type=melee weapon|property=!two-handed|rarity=none"), ["club", "light", "plain"]);
	assert.deepEqual(offered("type=martial weapon;ranged weapon"), ["bow", "pistol"]);
	assert.deepEqual(offered("type=melee weapon;ranged weapon"), ["bow", "club", "great", "light", "pistol", "plain"]);
});

test("an Answer that the filter does not allow any more stays", () => {
	const {value, missing, offered: names, result} = choice("type=martial weapon|property=light", "w great");
	assert.deepEqual([value, missing, names], [["w great"], false, ["great", "light", "pistol"]]);
	assert.ok(result.sheet.proficiencies.weaponNames.includes("w great"));
	assert.deepEqual(choice("type=martial weapon|property=light", "no such weapon").value, []);
});

test("a weapon that a class gives by range or without a property has the same rule and a text", () => {
	const inventory = ["great", "light", "bow", "club"].map(name => ({id: name, ref: `w ${name}|tst`, qty: 1, equipped: true}));
	const gives = fromFilter => {
		const {sheet} = hero([{all: {fromFilter}}], {inventory});
		return [sheet.attacks.filter(a => a.proficient && !a.unarmed).map(a => a.name.slice(2)), sheet.proficiencies.weaponNames];
	};
	assert.deepEqual(gives("type=martial weapon|property=!two-handed;!heavy"), [["light"], ["Martial weapons (not Heavy or Two-handed)"]]);
	assert.deepEqual(gives("type=martial weapon;melee weapon"), [["great", "light"], ["Martial melee weapons"]]);
	assert.deepEqual(gives("type=melee weapon|property=light;!heavy"), [["light", "club"], ["Melee weapons (Light, not Heavy)"]]);
	assert.deepEqual(gives("property=!two-handed"), [[], []], "too wide for a grant");
});
