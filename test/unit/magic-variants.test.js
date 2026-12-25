// Magic variants: entries that copy another variant, and the fields that change a value of the base item.
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {tempDir} from "../helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {resolveItem} from "../../shared/engine/items.js";
import {hoardLoot} from "../../shared/engine/loot-generator.js";
import {newCharacter} from "../../shared/character.js";

/** A variant with the source only in `inherits`, as most of them have it. */
const variant = (name, inherits = {}, more = {}) => ({name, type: "GV|DMG", requires: [{weapon: true}], inherits: {namePrefix: `${name.split(" ")[0]} `, source: "TST", rarity: "rare", entries: ["A test."], ...inherits}, ...more});

/** The data build with these official variants and these of one homebrew file with the source HB. */
async function load (official, homebrew = [], {contentPolicy = null, more = {}} = {}) {
	const dir = await writeFixtures(await tempDir("ledger-variants-"));
	await fs.writeFile(path.join(dir, "data", "magicvariants.json"), JSON.stringify({magicvariant: official}));
	const brews = homebrew.length || Object.keys(more).length ? [{id: "b", name: "Brew", data: {_meta: {sources: [{json: "HB", full: "Test Brew"}]}, magicvariant: homebrew, ...JSON.parse(JSON.stringify(more))}}] : [];
	const res = await buildCompendium(new DataLoader({dir}), brews, () => {}, {contentPolicy});
	return {res, report: res.report, idx: createIndex(JSON.parse(res.json))};
}
const dagger = (idx, key) => resolveItem(idx, {variant: key, base: "dagger|tst"});

/** The items of a hoard whose table has only this reference. */
function hoardOf (idx, ref, ruleset = "2024") {
	const loot = {individual: [], gems: [], art: [], hoard: [{min: 0, max: 30, coins: {}, rows: [[1, 100, {magic: [["A", "1"]]}]]}], magic: [["A", [[1, 100, {items: [ref]}]]]]};
	return hoardLoot({tables: {loot: {[ruleset]: loot}}, ruleset, idx, rand: () => 1}, {cr: 1, level: 1}).entries.map(({name, variant, base, key}) => ({name, variant, base, ...(key ? {key} : {})}));
}

/* Copies. */

const ROOT = variant("Quiet Weapon", {resist: ["fire"], bonusWeapon: "+1", srd: true}, {edition: "one", ammo: true});
const set = value => ({mode: "setProp", value});
const FIRST = {name: "Bright Blade", source: "AU", _copy: {name: "Quiet Weapon", source: "TST", _mod: {
	"inherits.srd": "remove", "inherits.source": set("AU"), "inherits.namePrefix": set("Bright "), "inherits.nameSuffix": set(" of Dawn"),
	"inherits.entries": {mode: "appendArr", items: {type: "entries", name: "Bright", entries: ["It shines."]}}, "inherits.resist": {mode: "appendIfNotExistsArr", items: "cold"},
}}};
const SECOND = {name: "Brighter Blade", source: "AU", _copy: {name: "Bright Blade", source: "AU", _mod: {"inherits.rarity": set("legendary"), "inherits.namePrefix": set("Brighter ")}}};

test("a variant that copies another one has its texts and effects, with the own changes", async () => {
	// The copy of a copy comes first, so the order in the file does not matter.
	for (const list of [[SECOND, FIRST, ROOT], [ROOT, FIRST, SECOND]]) {
		const {idx, res} = await load(list);
		assert.deepEqual(res.warnings, []);
		const first = dagger(idx, "bright blade|au");
		assert.deepEqual([first.name, first.source, first.rarity, first.bonusWeapon, first.resist, first.srd], ["Bright Dagger of Dawn", "AU", "rare", "+1", ["fire", "cold"], undefined]);
		assert.deepEqual(first.entries, ["A test.", {type: "entries", name: "Bright", entries: ["It shines."]}]);
		const second = dagger(idx, "brighter blade|au");
		assert.deepEqual([second.name, second.rarity, second.resist], ["Brighter Dagger of Dawn", "legendary", ["fire", "cold"]]);
		assert.deepEqual([idx.magicvariants.get("brighter blade|au").edition, idx.magicvariants.get("brighter blade|au").requires], ["one", [{weapon: true}]]);
		assert.deepEqual([...idx.magicvariants.keys()].sort(), ["bright blade|au", "brighter blade|au", "quiet weapon|tst"]);
	}
});

test("a homebrew variant can copy an official one, and it stays in its own source", async () => {
	const homebrew = [
		{name: "Quiet Weapon", source: "HB", _copy: {name: "Quiet Weapon", source: "TST", _mod: {"inherits.namePrefix": set("Silent ")}}},
		{name: "Loud Weapon", inherits: {source: "HB", namePrefix: "Loud "}, _copy: {name: "Quiet Weapon", source: "TST"}},
		{name: "Taken Weapon", source: "HB", _copy: {name: "Quiet Weapon", source: "TST", _mod: {name: set("Quiet Weapon"), source: set("TST"), "inherits.source": set("TST")}}},
	];
	const {idx, report} = await load([ROOT], homebrew);
	assert.deepEqual([...idx.magicvariants.keys()].sort(), ["loud weapon|hb", "quiet weapon|hb", "quiet weapon|tst", "taken weapon|hb"]);
	const item = dagger(idx, "quiet weapon|hb");
	assert.deepEqual([item.name, item.source, item.bonusWeapon, item.resist], ["Silent Dagger", "HB", "+1", ["fire"]]);
	assert.equal(dagger(idx, "quiet weapon|tst").name, "Quiet Dagger");
	// As for every copy, a field that the entry has itself stays as it is, here `inherits`.
	assert.deepEqual([dagger(idx, "loud weapon|hb").name, dagger(idx, "loud weapon|hb").bonusWeapon], ["Loud Dagger", undefined]);
	assert.deepEqual(report.brews, {});
});

test("a copy of an unknown variant gives a note, and a copy of itself does not stop the build", async () => {
	const {report, idx} = await load([ROOT], [{name: "Lost Weapon", source: "HB", _copy: {name: "No Weapon", source: "TST"}}], {more: {item: [{name: "Lost Ring", source: "HB", _copy: {name: "No Ring", source: "TST"}}]}});
	const rows = report.brews.b.rows.map(r => [r.kind, r.code, r.field, r.value, r.names]);
	assert.deepEqual(rows.sort(), [["item", "copy", "_copy", "No Ring|TST", ["Lost Ring"]], ["magicvariant", "copy", "_copy", "No Weapon|TST", ["Lost Weapon"]]]);
	assert.equal(dagger(idx, "lost weapon|hb").name, "Dagger");
	const copyOf = (name, of) => ({name, source: "HB", _copy: {name: of, source: "HB"}});
	const odd = [7, "x", [], {}, {name: null}, {name: "Quiet Weapon", source: "TST", _mod: 7}, {name: "Quiet Weapon", source: "TST", _mod: {"inherits": set(7)}}, {name: "Quiet Weapon", source: "TST", _mod: {"inherits.entries": [null, 7, {mode: "x"}]}}];
	const loop = await load([ROOT], [copyOf("Self", "Self"), copyOf("Left", "Right"), copyOf("Right", "Left"), ...odd.map((_copy, i) => ({name: `Odd${i}`, source: "HB", _copy}))]);
	assert.deepEqual([...loop.idx.magicvariants.keys()], ["quiet weapon|tst", "self|hb", "left|hb", "right|hb", ...odd.map((x, i) => `odd${i}|hb`)]);
	for (const key of loop.idx.magicvariants.keys()) assert.equal(typeof dagger(loop.idx, key).name, "string", key);
});

/* Fields that change a value of the base item. */

const armor = (inherits, more) => variant("Doubled Armor", {namePrefix: "", ...inherits}, {requires: [{armor: true}], ...more});
/** The item from a variant with these fields and a base item with those values. */
async function itemOf (inherits, base = {}) {
	const more = {baseitem: [{name: "Bent Plate Armor", source: "HB", type: "HA", armor: true, ac: 18, weight: 60, value: 1500, rarity: "none", property: ["Old|HB", {uid: "Odd|HB", note: "x"}], ...base}]};
	const {idx, report} = await load([ROOT], [armor({source: "HB", ...inherits}, {source: "HB"})], {more});
	return {item: resolveItem(idx, {variant: "doubled armor|hb", base: "bent plate armor|hb"}), notes: (report.brews.b?.rows || []).map(r => [r.code, r.field, r.value]), idx};
}
const values = async (...args) => { const {item, notes} = await itemOf(...args); return [item.weight, item.value, notes]; };

test("a variant can take a part out of the name of the base item", async () => {
	assert.equal((await itemOf({nameRemove: " Armor", nameSuffix: " Barding"})).item.name, "Bent Plate Barding");
	// The own prefix and suffix stay, and the text is no pattern.
	assert.equal((await itemOf({nameRemove: "Bent ", namePrefix: "Bent and "})).item.name, "Bent and Plate Armor");
	for (const text of [".", "(", "[a-z]+", "(a+)+$", "$&", "", "nothing"]) assert.equal((await itemOf({nameRemove: text})).item.name, "Bent Plate Armor", text);
	assert.equal((await itemOf({nameRemove: "Bent Plate Armor"})).item.name, "Bent Plate Armor", "an item always has a name");
});

test("a variant can change the weight and the value by a factor or by a formula", async () => {
	assert.deepEqual(await values({}), [60, 1500, []]);
	assert.deepEqual(await values({weightMult: 2, valueMult: 4}), [120, 6000, []]);
	assert.deepEqual(await values({weightMult: 2, weightExpression: "[[baseItem.weight]] * 2", valueMult: 4, valueExpression: "[[baseItem.value]] * 4"}), [120, 6000, []]);
	assert.deepEqual(await values({valueExpression: "[[baseItem.value]] + 50000"}), [60, 51500, []]);
	assert.deepEqual(await values({weightExpression: "10 + [[weight]] / 4 * 2 - 0.5", valueExpression: "[[item.value]]"}), [39.5, 1500, []]);
	// A weight of the variant itself comes before a factor.
	assert.deepEqual(await values({weight: 3, weightMult: 2}), [3, 1500, []]);
	// Without a value of the base item, there is nothing to change.
	assert.deepEqual(await values({valueExpression: "[[baseItem.value]] + 50000", weightMult: 2}, {value: undefined, weight: undefined}), [undefined, undefined, []]);
});

test("a variant can add and remove properties", async () => {
	const props = async inherits => { const {item, notes} = await itemOf(inherits); return [item.property, notes]; };
	assert.deepEqual(await props({propertyAdd: ["New|HB", "Old|HB", "Odd|HB"]}), [["Old|HB", {uid: "Odd|HB", note: "x"}, "New|HB"], []]);
	assert.deepEqual(await props({propertyRemove: ["Odd|HB"], propertyAdd: ["New|HB"]}), [["Old|HB", "New|HB"], []]);
	assert.deepEqual((await itemOf({propertyAdd: ["New|HB"]}, {property: undefined})).item.property, ["New|HB"]);
	assert.equal((await itemOf({propertyRemove: ["Old|HB", "Odd|HB"]})).item.property, undefined);
	// The fields are for the variant. The item has only the result.
	const {item} = await itemOf({propertyAdd: ["New|HB"], propertyRemove: ["x"], nameRemove: "x", weightMult: 2, valueMult: 2, weightExpression: "1", valueExpression: "1"});
	assert.deepEqual(Object.keys(item).filter(k => /^(property|name|weight|value)[A-Z]/.test(k)), []);
});

test("a wrong formula changes nothing, gives a note, and never runs", async () => {
	globalThis.ranFormula = 0;
	for (const text of ["globalThis.ranFormula = 1", "[[constructor]]", "[[baseItem.name]] * 2", "2 ** 3", "1 +", "* 2", "1 2", "1d6", "", "[[baseItem.value]] / 0", "1+".repeat(200) + "1", "(1)"]) {
		assert.deepEqual(await values({valueExpression: text}), [60, 1500, [["value", "valueExpression", text.slice(0, 80)]]], text);
	}
	assert.deepEqual(await values({weightExpression: "[[baseItem.weight]] - 100"}), [60, 1500, []], "no weight is below 0");
	assert.equal(globalThis.ranFormula, 0);
	delete globalThis.ranFormula;
});

test("no wrong form of these fields stops the build or the sheet", async () => {
	const BAD = ["text", 7, -1, true, null, {}, [], [null], [7], [{}], {a: null}, {toString: 1, valueOf: 1}, {length: 3}];
	const FIELDS = ["propertyAdd", "propertyRemove", "nameRemove", "weightMult", "weightExpression", "valueMult", "valueExpression"];
	const list = BAD.flatMap((bad, i) => FIELDS.map(f => variant(`Odd${i} ${f}`, {source: "HB", [f]: bad}, {source: "HB"})));
	const {idx} = await load([ROOT], list);
	// `raw` is what the sheet of a page would get without the data check.
	const raw = createIndex({...idx.bundle, magicvariant: list});
	for (const ix of [idx, raw]) for (const v of list) {
		const key = `${v.name.toLowerCase()}|hb`;
		const char = {...newCharacter({ruleset: "2024", name: "A"}), levels: [{class: "fighter|tst"}], inventory: [{id: "i", variant: key, base: "dagger|tst", qty: 2, equipped: true, attuned: true}]};
		const {sheet} = evaluate(char, ix);
		assert.match(sheet.inventory[0].name, /Dagger/, v.name);
		assert.ok(Number.isFinite(sheet.carry.weight) && sheet.carry.weight >= 0, v.name);
		assert.ok([undefined, null].includes(dagger(ix, key).value) || dagger(ix, key).value >= 0, v.name);
	}
});

test("the sheet counts the changed weight, and the treasure finds the changed name", async () => {
	const {idx} = await itemOf({nameRemove: " Armor", nameSuffix: " Barding", weightMult: 2, propertyAdd: ["New|HB"]});
	const char = {...newCharacter({ruleset: "2024", name: "A"}), levels: [{class: "fighter|tst"}], inventory: [{id: "i", variant: "doubled armor|hb", base: "bent plate armor|hb", qty: 1, equipped: false, attuned: false}]};
	const {sheet} = evaluate(char, idx);
	assert.deepEqual([sheet.inventory[0].name, sheet.carry.weight], ["Bent Plate Barding", 120]);
	// A table names the finished item.
	const own = createIndex({...idx.bundle, magicvariant: [armor({source: "XDMG", nameRemove: " Armor", nameSuffix: " Barding"})]});
	assert.deepEqual(hoardOf(own, "Bent Plate Barding|xdmg"), [{variant: "doubled armor|xdmg", base: "bent plate armor|hb", name: "Bent Plate Barding"}]);
});

/* The treasure generator. */

test("the treasure gives the official item when homebrew has the same full name", async () => {
	const official = variant("+1 Weapon", {source: "XDMG"});
	const other = (name, more) => variant(name, {source: "XDMG", namePrefix: "+1 ", entries: ["Not this one."]}, {source: "HB", ...more});
	const copyOfDagger = {name: "Dagger", source: "HB", weapon: true, type: "M"};
	const {idx} = await load([official], [other("Fake Weapon"), other("Other Weapon"), variant("Own Weapon", {source: "XDMG"}, {source: "HB"})], {more: {baseitem: [copyOfDagger]}});
	const {magicvariant, baseitem} = idx.bundle;
	for (const ix of [idx, createIndex({...idx.bundle, magicvariant: [...magicvariant].reverse(), baseitem: [...baseitem].reverse()})]) {
		assert.deepEqual(hoardOf(ix, "+1 Dagger|XDMG"), [{name: "+1 Dagger", variant: "+1 weapon|xdmg", base: "dagger|tst"}]);
		// A name that no official item has can be of homebrew, and an official base item comes first there too.
		assert.deepEqual(hoardOf(ix, "Own Dagger|XDMG"), [{name: "Own Dagger", variant: "own weapon|xdmg", base: "dagger|tst"}]);
	}
	// Without the official variant, the homebrew counts, and the order does not matter there either.
	for (const list of [magicvariant, [...magicvariant].reverse()]) {
		const ix = createIndex({...idx.bundle, magicvariant: list.filter(v => v._brew)});
		assert.deepEqual(hoardOf(ix, "+1 Dagger|XDMG"), [{name: "+1 Dagger", variant: "fake weapon|xdmg", base: "dagger|tst"}]);
	}
});
