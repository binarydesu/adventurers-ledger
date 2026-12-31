// The resistances and immunities that the player adds by hand: in the document, on the sheet and in each export.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {LIMITS, ValidationError, newCharacter, validateCharacter} from "../../shared/character.js";
import {applyFields, diffFields, mergeChanges, withoutPrivate} from "../../shared/character-fields.js";
import {defenseOptions} from "../../shared/engine/own-defenses.js";
import {resistedDamage} from "../../shared/engine/damage.js";
import {buildSheetPdf} from "../../shared/pdf/sheet-pdf.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {importFoundryActor} from "../../shared/foundry/import.js";
import {t} from "../../client/src/i18n/index.js";
import {change, load, makeApp, FakeNet, table, until} from "../helpers/table-pair.mjs";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const OWN = [
	{id: "r", kind: "resist", value: "cold", note: "From the land"},
	{id: "i", kind: "immune", value: "poison", note: null},
	{id: "c", kind: "conditionImmune", value: "poisoned", note: null},
	{id: "v", kind: "vulnerable", value: "fire", note: null},
];
const hero = (customDefenses, extra = {}) => ({
	...newCharacter({ruleset: "2024", name: "Own"}), species: {key: "testling|tst"}, levels: [{class: "fighter|tst", hp: null}],
	...(customDefenses === undefined ? {} : {customDefenses}), ...extra,
});
const defenses = ({sheet}) => [sheet.resist, sheet.immune, sheet.conditionImmune, sheet.vulnerable];

test("own entries are in the four lists of the sheet", () => {
	assert.deepEqual(defenses(evaluate(hero(OWN), idx)), [["cold"], ["poison"], ["poisoned"], ["fire"]]);
	assert.deepEqual(defenses(evaluate(hero(), idx)), [[], [], [], []]);
});

test("damage of the type changes as with a resistance of the data", () => {
	const {sheet} = evaluate(hero(OWN), idx);
	assert.deepEqual(resistedDamage(11, "cold", sheet), {damage: 5, reason: "resist"});
	assert.deepEqual(resistedDamage(11, "poison", sheet), {damage: 0, reason: "immune"});
});

test("a value that the data gives too is there once, and stays without the own entry", () => {
	const ring = {name: "Cold Ring", source: "HB", rarity: "rare", resist: ["cold"], entries: ["Test."]};
	const own = {...idx, items: new Map(idx.items).set("cold ring|hb", ring)};
	const inventory = [{id: "a", ref: "cold ring|hb", qty: 1, equipped: true}];
	assert.deepEqual(evaluate(hero(OWN, {inventory}), own).sheet.resist, ["cold"]);
	assert.deepEqual(evaluate(hero([], {inventory}), own).sheet.resist, ["cold"]);
});

test("the document keeps valid entries, and a character without them has no new field", () => {
	assert.deepEqual(validateCharacter(hero(OWN)).customDefenses, OWN);
	assert.deepEqual(validateCharacter(hero([{id: "x", kind: "resist", value: "fire", more: 1}])).customDefenses, [{id: "x", kind: "resist", value: "fire", note: null}]);
	for (const none of [undefined, null, []]) assert.ok(!("customDefenses" in validateCharacter(hero(none))));
});

const entry = more => ({id: "x", kind: "resist", value: "fire", note: null, ...more});
const BAD_IDS = [null, 7, "a b", ""].map(id => entry({id}));
const BAD_ENTRIES = [
	null, 7, "fire", [], {}, entry({kind: "absorb"}), entry({kind: "constructor"}), entry({kind: null}),
	entry({value: null}), entry({value: ["fire"]}), entry({value: "Fire"}), entry({value: "unknown"}), entry({value: "constructor"}), entry({value: "poisoned"}),
	entry({kind: "conditionImmune", value: ""}), entry({kind: "conditionImmune", value: "Poisoned"}), entry({kind: "conditionImmune", value: " poisoned"}), entry({kind: "conditionImmune", value: {}}),
	entry({kind: "conditionImmune", value: "a".repeat(61)}), entry({kind: "conditionImmune", value: "a\nb"}), entry({kind: "conditionImmune", value: "a\u202eb"}), entry({kind: "conditionImmune", value: "{@b a}"}), entry({kind: "conditionImmune", value: "poisoned|tst"}),
];

test("the document refuses wrong types, unknown values, long notes, equal ids and too many entries", () => {
	const refused = list => assert.throws(() => validateCharacter(hero(list)), ValidationError, JSON.stringify(list)?.slice(0, 80));
	for (const bad of [7, "fire", true, {}, {length: 1}]) refused(bad);
	for (const bad of [...BAD_IDS, ...BAD_ENTRIES]) refused([bad]);
	for (const note of [7, {}, "a".repeat(LIMITS.shortText + 1)]) refused([entry({note})]);
	refused([entry(), entry({value: "cold"})]);
	const many = n => Array.from({length: n}, (_, i) => entry({id: `x${i}`}));
	refused(many(LIMITS.customDefenses + 1));
	assert.equal(validateCharacter(hero(many(LIMITS.customDefenses))).customDefenses.length, LIMITS.customDefenses);
});

test("a wrong type in the document never stops the sheet and changes nothing", () => {
	for (const bad of [null, 7, "fire", true, {}, {length: 3}, ...BAD_ENTRIES.map(e => [e])]) {
		assert.deepEqual(defenses(evaluate(hero(bad), idx)), [[], [], [], []], JSON.stringify(bad));
	}
	assert.deepEqual(evaluate(hero([null, entry()]), idx).sheet.resist, ["fire"]);
});

test("two writers: each entry is a field, and the last one can go", () => {
	const [a, b] = [validateCharacter(hero()), validateCharacter(hero(OWN))];
	const changes = diffFields(a, b);
	assert.deepEqual(changes.map(c => c.field), OWN.map(e => `customDefenses/${e.id}`));
	assert.deepEqual(validateCharacter(applyFields(a, changes)), b);
	assert.deepEqual(validateCharacter(applyFields(b, diffFields(b, a))), a);
	const both = mergeChanges({data: validateCharacter(hero([OWN[0]])), times: {}}, [{field: "customDefenses/i", old: null, value: OWN[1], age: 0}], {now: 1.8e12, sender: "me"});
	assert.deepEqual(both.data.customDefenses, OWN.slice(0, 2));
	// The DM reads the document without the private fields.
	assert.deepEqual(withoutPrivate(b).customDefenses, OWN);
});

test("the PDF shows own entries", () => {
	const char = hero(OWN);
	const text = Buffer.from(buildSheetPdf({char, result: evaluate(char, idx), idx, t})).toString("latin1");
	assert.match(text, /\(Resistances[^)]*\)[^]*?cold/);
	assert.match(text, /\(Immunities[^)]*\)[^]*?poison, poisoned/);
});

test("Foundry: the actor has the traits, and export with import keeps the entries", () => {
	const char = validateCharacter(hero(OWN));
	const actor = exportFoundryActor(char, evaluate(char, idx), idx);
	const {dr, di, ci, dv} = actor.system.traits;
	assert.deepEqual([dr, di, ci, dv].map(({value, custom}) => [...value, custom]), [["cold", ""], ["poison", ""], ["poisoned", ""], ["fire", ""]]);
	const back = importFoundryActor(JSON.parse(JSON.stringify(actor)), idx);
	assert.deepEqual(back.char.customDefenses, OWN);
	assert.deepEqual(defenses(back.result), [["cold"], ["poison"], ["poisoned"], ["fire"]]);
	const plain = exportFoundryActor(hero(), evaluate(hero(), idx), idx);
	assert.ok(!("customDefenses" in plain.flags["adventurers-ledger"]));
	assert.ok(!("customDefenses" in importFoundryActor(JSON.parse(JSON.stringify(plain)), idx).char));
});

test("Foundry: a condition that it does not know is a text of the actor", () => {
	const own = values => values.map((value, i) => ({id: `c${i}`, kind: "conditionImmune", value, note: null}));
	const traits = values => { const char = validateCharacter(hero(own(values))); return exportFoundryActor(char, evaluate(char, idx), idx).system.traits.ci; };
	assert.deepEqual(traits(["dazed"]), {value: [], custom: "dazed"});
	assert.deepEqual(traits(["poisoned", "slowed", "dazed", "disease"]), {value: ["diseased", "poisoned"], custom: "dazed;slowed"});
	assert.equal(traits(Array.from({length: 9}, (_, i) => `${i}${"a".repeat(50)}`)).custom.length, 200);
});

test("a copy, a backup and the page of the DM have the entries", async ctx => {
	const {gm, player, hero: mine} = await table(ctx);
	await change(player, mine.id, d => ({...d, customDefenses: OWN}));
	await until(async () => (await load(gm, mine.id)).data.customDefenses?.length === OWN.length, "the entries at the DM");
	assert.deepEqual((await load(gm, mine.id)).data.customDefenses, OWN);
	const {character} = await player.api("POST", `/api/characters/${mine.id}/clone`);
	assert.deepEqual((await load(player, character.id)).data.customDefenses, OWN);
	const other = makeApp(new FakeNet());
	await other.api("POST", "/api/local/restore", JSON.parse(JSON.stringify(await player.api("GET", "/api/local/backup"))));
	for (const id of [mine.id, character.id]) assert.deepEqual((await load(other, id)).data.customDefenses, OWN);
});

test("the player chooses from the damage types, or from the conditions of the data", () => {
	const data = {bundle: {condition: [{name: "Poisoned", source: "A"}, {name: "Poisoned", source: "B"}, {name: "Dazed", source: "HB"}, {name: 7}, null, {name: "{@b x}"}], status: [{name: "Bloodied", source: "A"}]}};
	assert.equal(defenseOptions(data, "resist").length, 13);
	assert.deepEqual(defenseOptions(data, "immune"), defenseOptions(data, "resist"));
	assert.deepEqual(defenseOptions(data, "conditionImmune"), ["dazed", "disease", "poisoned"]);
	for (const broken of [null, {}, {bundle: {condition: 7}}]) assert.deepEqual(defenseOptions(broken, "conditionImmune"), ["disease"]);
	assert.ok(defenseOptions(idx, "conditionImmune").includes("poisoned"));
});
