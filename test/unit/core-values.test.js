// The check of the core values: when 5etools changes the form of a field, the app must say so.
import {test} from "node:test";
import assert from "node:assert/strict";
import en from "../../client/src/i18n/en.js";
import {NEEDED_LISTS} from "../../server/data/compendium.js";
import {CORE_VALUES, measureCoreValues, missingCoreValues} from "../../shared/engine/core-values.js";
import {fixtureIndex} from "../helpers/helpers.mjs";

const many = (n, make) => Array.from({length: n}, (_, i) => make(i));
const caster = i => ({
	name: `Class ${i}`, source: "TST", edition: i % 2 ? "one" : "classic", hd: {number: 1, faces: 8}, proficiency: ["wis"],
	startingProficiencies: {skills: [{choose: {from: ["arcana"], count: 2}}], weapons: ["simple"], armor: ["light"]},
	classFeatures: ["A|B|C|1"], casterProgression: "full", spellcastingAbility: "int", cantripProgression: [2, 3], spellsKnownProgression: [2], preparedSpells: "<$level$>", preparedSpellsProgression: [4],
	preparedSpellsChange: "restLong", spellsKnownProgressionFixed: [6], itemMasteriesProgression: {any: [1]}, optionalfeatureProgression: [{featureType: ["X"], progression: {1: 1}}],
	classTableGroups: [{rowsSpellProgression: [[2, 0]]}],
});
const weapon = i => ({
	name: `Weapon ${i}`, source: "OLD", weaponCategory: "simple", dmg1: "1d6", dmg2: "1d8", dmgType: "P", property: ["V"], range: "20/60", ammoType: "arrow", weight: 1, value: 1, ac: 11,
});
const sources = [{id: "OLD", edition: "2014"}, {id: "NEW", edition: "2024"}];
const lists = () => ({class: many(20, caster), baseitem: many(10, weapon), action: [{name: "Go"}]});
const what = l => missingCoreValues(l, sources).map(m => `${m.what} ${m.rules.join("+")}`.trim());

test("core values: data in the known form has nothing missing", async () => {
	assert.deepEqual(what(lists()), []);
	// The small synthetic data says nothing about the format.
	const {res} = await fixtureIndex();
	assert.deepEqual(res.bundle.meta.missing, []);
});

test("core values: a renamed field is found, also when only one rules version has the new name", () => {
	const rename = (l, only = () => true) => ({...l, class: l.class.map(c => (only(c) ? {...c, classTableGroups: [{rowsSlots: [[2, 0]]}]} : c))});
	assert.deepEqual(what(rename(lists())), ["slots 2024+2014"]);
	assert.deepEqual(what(rename(lists(), c => c.edition === "one")), ["slots 2024"]);
	assert.deepEqual(what({...lists(), class: lists().class.map(c => ({...c, hd: "d8"}))}).map(s => s.split(" ")[0]), ["hitDice"]);
	const one = {skills: [{choose: {from: ["arcana"], count: 1}}], weapons: ["simple"], armor: ["light"]};
	assert.deepEqual(what({...lists(), class: lists().class.map(c => ({...c, startingProficiencies: one}))}), ["classSkills 2024+2014"]);
	assert.deepEqual(what({...lists(), class: lists().class.map(({edition, ...c}) => ({...c, rules: edition}))}), ["edition"]);
});

test("core values: an entry without a rules version takes that of its book, and two checks give one name", () => {
	const l = {...lists(), baseitem: many(10, weapon).map(({dmg1, dmg2, ...w}) => ({...w, damage: dmg1}))};
	assert.deepEqual(what(l), ["weaponDamage 2014"]);
	assert.deepEqual(measureCoreValues(l, []).filter(m => m.kind === "baseitem"), []);
});

test("core values: one other entry does not matter, and homebrew does not count", () => {
	const l = lists();
	l.class[0] = {name: "Odd", source: "TST", edition: "classic"};
	assert.deepEqual(what(l), []);
	const brew = many(200, i => ({name: `Brew ${i}`, source: "HB", edition: "one", _brew: "b1"}));
	assert.deepEqual(what({...lists(), class: [...lists().class, ...brew]}), []);
	assert.deepEqual(what({...lists(), action: [{name: "Own", _brew: "b1"}]}), ["action"]);
});

test("core values: a part of the data gives no result", () => {
	assert.deepEqual(what({class: many(3, i => ({name: `C${i}`, source: "TST", edition: "one"}))}), []);
	assert.deepEqual(what({}), []);
});

test("core values: every name has a text", () => {
	for (const name of [...CORE_VALUES, ...Object.keys(NEEDED_LISTS).map(k => `list.${k}`)]) assert.equal(typeof en[`data.missing.${name}`], "string", name);
	for (const key of Object.keys(en).filter(k => k.startsWith("data.missing.") && k !== "data.missing.rules")) {
		const name = key.slice("data.missing.".length);
		assert.ok(CORE_VALUES.includes(name) || name.replace("list.", "") in NEEDED_LISTS, key);
	}
});
