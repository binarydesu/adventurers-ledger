// The immunities of active items: on the sheet, in the PDF, in the Foundry export and against damage.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {resistedDamage} from "../../shared/engine/damage.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {buildSheetPdf} from "../../shared/pdf/sheet-pdf.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {t} from "../../client/src/i18n/index.js";

let idx, dir;
before(async () => {
	({idx, dir} = await fixtureIndex());
});

const AMULET = {name: "Test Amulet", source: "HB", rarity: "rare", reqAttune: true, resist: ["fire"], immune: ["Poison"], conditionImmune: ["Poisoned"], entries: ["Test."]};

/** The index of the fixtures with one more item. */
const withItem = item => ({...idx, items: new Map(idx.items).set(`${item.name}|${item.source}`.toLowerCase(), item)});
const hero = (entry = {}) => ({
	...newCharacter({ruleset: "2024", name: "Imm"}), species: {key: "testling|tst"}, levels: [{class: "fighter|tst", hp: null}],
	inventory: [{id: "a", ref: "test amulet|hb", qty: 1, equipped: true, attuned: true, ...entry}],
});
const defenses = ({sheet}) => ({resist: sheet.resist, immune: sheet.immune, conditionImmune: sheet.conditionImmune});

test("an active item gives its immunities beside its resistance", () => {
	assert.deepEqual(defenses(evaluate(hero(), withItem(AMULET))), {resist: ["fire"], immune: ["poison"], conditionImmune: ["poisoned"]});
});

test("an item that is not equipped, or not attuned although it needs it, gives nothing", () => {
	const none = {resist: [], immune: [], conditionImmune: []};
	assert.deepEqual(defenses(evaluate(hero({equipped: false}), withItem(AMULET))), none);
	assert.deepEqual(defenses(evaluate(hero({attuned: false}), withItem(AMULET))), none);
	const free = evaluate(hero({attuned: false}), withItem({...AMULET, reqAttune: undefined}));
	assert.deepEqual(defenses(free).immune, ["poison"], "no attunement needed");
});

test("the immunity of an item stops all damage of its type, also beside a resistance", () => {
	const {sheet} = evaluate(hero(), withItem({...AMULET, resist: ["fire", "poison"]}));
	assert.deepEqual(resistedDamage(10, "poison", sheet), {damage: 0, reason: "immune"});
	assert.deepEqual(resistedDamage(10, "fire", sheet), {damage: 5, reason: "resist"});
});

test("the PDF shows the immunities of an item", () => {
	const char = hero();
	const result = evaluate(char, withItem(AMULET));
	const text = Buffer.from(buildSheetPdf({char, result, idx, t})).toString("latin1");
	assert.match(text, /\(Immunities[^)]*\)[^]*?poison, poisoned/);
});

test("the Foundry export has the immunities of an item once, as traits of the actor", () => {
	const own = withItem({...AMULET, conditionImmune: ["poisoned", "disease"]});
	const char = hero();
	const actor = exportFoundryActor(char, evaluate(char, own), own);
	assert.deepEqual(actor.system.traits.di, {value: ["poison"], custom: ""});
	assert.deepEqual([...actor.system.traits.ci.value].sort(), ["diseased", "poisoned"], "Foundry has its own name for disease");
	assert.deepEqual(actor.items.find(i => i.name === "Test Amulet").effects, []);
});

test("the data build keeps the immunities of items and of magic variants", async () => {
	const brew = {
		_meta: {sources: [{json: "HB"}], edition: "one"},
		item: [AMULET],
		magicvariant: [{name: "Calm Weapon", source: "HB", type: "GV|HB", requires: [{weapon: true}], inherits: {namePrefix: "Calm ", source: "HB", rarity: "rare", immune: ["psychic"], conditionImmune: ["charmed"], entries: ["Test."]}}],
	};
	const res = await buildCompendium(new DataLoader({dir}), [{id: "b1", name: "Brew", data: brew}], () => {});
	const char = hero();
	char.inventory.push({id: "b", variant: "calm weapon|hb", base: "dagger|tst", qty: 1, equipped: true});
	assert.deepEqual(defenses(evaluate(char, createIndex(JSON.parse(res.json)))), {resist: ["fire"], immune: ["poison", "psychic"], conditionImmune: ["charmed", "poisoned"]});
});

test("a value of the wrong type in an item changes nothing and never stops the sheet", () => {
	const conditional = [{immune: ["cold"], note: "in the dark", cond: true}, {choose: {from: ["cold", "acid"]}}];
	for (const bad of [null, 7, true, "poison", {}, {poison: true}, [null, 7, [], {}, {choose: null}], conditional]) {
		const {sheet, choices} = evaluate(hero(), withItem({...AMULET, immune: bad, conditionImmune: bad}));
		assert.deepEqual([sheet.immune, sheet.conditionImmune], [[], []], JSON.stringify(bad));
		assert.ok(!choices.some(c => c.id.includes(":resist:")), "an item asks nothing");
	}
	const mixed = evaluate(hero(), withItem({...AMULET, immune: [...conditional, "acid"]}));
	assert.deepEqual(mixed.sheet.immune, ["acid"]);
});
