// Magic variants: entries that copy another variant, and the fields that change a value of the base item.
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {parseBlocklist} from "../../shared/engine/blocklist.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {resolveItem} from "../../shared/engine/items.js";
import {hoardLoot} from "../../shared/engine/loot-generator.js";
import {newCharacter} from "../../shared/character.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";

/** A variant with the source only in `inherits`, as most of them have it. */
const variant = (name, inherits = {}, more = {}) => ({name, type: "GV|DMG", requires: [{weapon: true}], inherits: {namePrefix: `${name.split(" ")[0]} `, source: "TST", rarity: "rare", entries: ["A test."], ...inherits}, ...more});

/** The data build with these official variants and these of one homebrew file with the source HB. */
async function load (official, homebrew = [], {contentPolicy = null, more = {}, loot = null} = {}) {
	const dir = await writeFixtures(await tempDir("ledger-variants-"));
	await fs.writeFile(path.join(dir, "data", "magicvariants.json"), JSON.stringify({magicvariant: official}));
	if (loot) await fs.writeFile(path.join(dir, "data", "loot.json"), JSON.stringify(loot));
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

/* The text. */

test("the text of a variant has the name of the base item and the damage type as words", async () => {
	const text = async (entries, base = "dagger|tst", inherits = {}) => {
		const {idx} = await load([variant("+1 Weapon", {bonusWeapon: "+1", entries, ...inherits})], [], {more: {baseitem: [{name: "Iron Arrow", source: "HB", type: "A", weapon: true, rarity: "none"}, {name: "Odd Club", source: "HB", type: "M", weapon: true, dmgType: "constructor"}]}});
		return resolveItem(idx, {variant: "+1 weapon|tst", base}).entries;
	};
	assert.deepEqual(await text(["{=baseName/at} {=baseName/l} of light.", "One of {=baseName/a} {@i {=baseName/l}s} with {=bonusWeapon}, {=baseName}, {=baseName/u}."], "iron arrow|hb"),
		["An iron arrow of light.", "One of an {@i iron arrows} with +1, Iron Arrow, IRON ARROW."]);
	assert.deepEqual(await text(["{=baseName/at} {=baseName/l} deals 7 {=dmgType} damage."]), ["A dagger deals 7 piercing damage."]);
	// The text below a heading has placeholders too.
	assert.deepEqual(await text([{type: "entries", name: "{=baseName}", entries: ["Deals {=dmgType}."]}]), [{type: "entries", name: "Dagger", entries: ["Deals piercing."]}]);
	// Ammunition has no damage type, and homebrew can have a wrong placeholder. Nothing of it stays in the text.
	assert.deepEqual(await text(["Takes 7 {=dmgType} damage."], "iron arrow|hb"), ["Takes 7 damage."]);
	assert.deepEqual(await text(["A {=constructor} b {=__proto__/l} c {=property} d {=} e {=/} f {=nothing/a} g."]), ["A b c d e f g."]);
	assert.deepEqual(await text(["{=baseName/zl?}", 7, {a: null}]), ["dagger", 7, {a: null}]);
	assert.deepEqual(await text(["{=dmgType}"], "odd club|hb"), ["constructor"]);
	assert.deepEqual(await text([], undefined, {entries: "{=baseName/l}"}), ["dagger"]);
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
	assert.deepEqual(await values({}), [60, undefined, []]);
	assert.deepEqual(await values({weightMult: 2, valueMult: 4}), [120, 6000, []]);
	assert.deepEqual(await values({weightMult: 2, weightExpression: "[[baseItem.weight]] * 2", valueMult: 4, valueExpression: "[[baseItem.value]] * 4"}), [120, 6000, []]);
	assert.deepEqual(await values({valueExpression: "[[baseItem.value]] + 50000"}), [60, 51500, []]);
	assert.deepEqual(await values({weightExpression: "10 + [[weight]] / 4 * 2 - 0.5", valueExpression: "[[item.value]]"}), [39.5, 1500, []]);
	// A weight of the variant itself comes before a factor.
	assert.deepEqual(await values({weight: 3, weightMult: 2, value: 9, valueMult: 2}), [3, 9, []]);
	// Without a value of the base item, there is nothing to change.
	assert.deepEqual(await values({valueExpression: "[[baseItem.value]] + 50000", weightMult: 2}, {value: undefined, weight: undefined}), [undefined, undefined, []]);
});

test("a magic item does not have the price of the plain item", async () => {
	const horn = {name: "Loud Horn", source: "HB", type: "INS", rarity: "rare", baseItem: "horn|hb"};
	const more = {baseitem: [{name: "Horn", source: "HB", type: "INS", value: 300, weight: 2, rarity: "none"}, {name: "Priced Mace", source: "HB", type: "M", weapon: true, value: 500, rarity: "none"}], item: [horn, {...horn, name: "Dear Horn", value: 7000}]};
	const {idx} = await load([variant("+1 Weapon"), variant("Silver Weapon", {rarity: "unknown", valueExpression: "[[baseItem.value]] + 10000"})], [], {more});
	const char = {...newCharacter({ruleset: "2024", name: "A"}), levels: [{class: "fighter|tst"}], inventory: [
		{variant: "+1 weapon|tst", base: "priced mace|hb"}, {variant: "silver weapon|tst", base: "priced mace|hb"}, {ref: "priced mace|hb"}, {ref: "loud horn|hb"}, {ref: "dear horn|hb"}, {ref: "horn|hb"},
	].map((e, i) => ({id: `i${i}`, qty: 1, equipped: false, attuned: false, ...e}))};
	const items = char.inventory.map(e => resolveItem(idx, e));
	assert.deepEqual(items.map(i => i.value), [undefined, 10500, 500, undefined, 7000, 300]);
	assert.equal(items[3].weight, 2, "the other values of the base item stay");
	// Foundry has 0 for an item without a price.
	const actor = exportFoundryActor(char, evaluate(char, idx), idx);
	assert.deepEqual(actor.items.filter(i => i.system.price).map(i => i.system.price.value), [0, 105, 5, 0, 70, 3, 0], "the last one is the unarmed strike");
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
		assert.deepEqual(await values({valueExpression: text}), [60, undefined, [["value", "valueExpression", text.slice(0, 80)]]], text);
	}
	assert.deepEqual(await values({weightExpression: "[[baseItem.weight]] - 100"}), [60, undefined, []], "no weight is below 0");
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

/* The block of one variant. */

const block = (name, source, kind = "item") => ({mode: "blacklist", sources: [], entities: [{kind, name, source}]});

test("a block of the kind `item` hides the magic variant with this name and source", async () => {
	const list = [variant("Quiet Weapon"), variant("Loud Weapon", {}, {source: "TST"})];
	const homebrew = [variant("Quiet Weapon", {source: "HB"}), variant("Mixed Weapon", {source: "TST"}, {source: "HB"})];
	const ALL = ["quiet weapon|tst", "loud weapon|tst", "quiet weapon|hb", "mixed weapon|tst"];
	const left = async (...args) => [...(await load(list, homebrew, {contentPolicy: block(...args)})).idx.magicvariants.keys()];
	const without = (...keys) => ALL.filter(k => !keys.includes(k));
	assert.deepEqual(await left("Quiet Weapon", "TST"), without("quiet weapon|tst"));
	assert.deepEqual(await left("LOUD weapon", "tst"), without("loud weapon|tst"));
	assert.deepEqual(await left("Quiet Weapon", "HB"), without("quiet weapon|hb"));
	// Both sources of a variant are its own.
	assert.deepEqual([await left("Mixed Weapon", "HB"), await left("Mixed Weapon", "TST")], [without("mixed weapon|tst"), without("mixed weapon|tst")]);
	for (const other of [["Quiet", "TST"], ["Quiet Weapon", "TS1"], ["Quiet Weapon", "TST", "baseitem"], ["Quiet Weapon", "TST", "spell"]]) assert.deepEqual(await left(...other), ALL, other.join());
	// A copy of a blocked variant stays, as for items.
	const {idx} = await load([ROOT, FIRST], [], {contentPolicy: block("Quiet Weapon", "TST")});
	assert.deepEqual([[...idx.magicvariants.keys()], dagger(idx, "bright blade|au").bonusWeapon], [["bright blade|au"], "+1"]);
});

test("a character with a blocked variant is like one with another blocked item", async () => {
	const {idx} = await load([variant("Quiet Weapon", {resist: ["fire"]})], [], {contentPolicy: {mode: "blacklist", sources: [], entities: [{kind: "item", name: "Quiet Weapon", source: "TST"}, {kind: "baseitem", name: "Shortsword", source: "TST"}]}});
	const of = entry => {
		const {sheet, warnings} = evaluate({...newCharacter({ruleset: "2024", name: "A"}), levels: [{class: "fighter|tst"}], inventory: [{id: "i", qty: 1, equipped: true, attuned: true, ...entry}]}, idx);
		return [sheet.inventory, sheet.resist, sheet.attacks.filter(a => a.itemId), warnings.map(w => w.key)];
	};
	assert.deepEqual(of({variant: "quiet weapon|tst", base: "dagger|tst"}), of({ref: "shortsword|tst"}));
	assert.ok(of({ref: "shortsword|tst"})[3].includes("warn.unknownItem"));
	const missing = entry => evaluate({...newCharacter({ruleset: "2024", name: "A"}), inventory: [{id: "i", qty: 1, ...entry}]}, idx).warnings.filter(w => w.key === "warn.unknownItem").map(w => w.params.ref);
	assert.deepEqual(missing({variant: "quiet weapon|tst", base: "dagger|tst"}), ["quiet weapon|tst"], "only the variant is missing");
	assert.deepEqual(missing({variant: "quiet weapon|tst", base: "shortsword|tst"}), ["shortsword|tst"], "the base item is missing too");
});

test("the treasure tables do not name a finished item of a blocked variant", async () => {
	const names = ["+1 Dagger|XDMG", "Quiet Dagger|XDMG", "+1 Weapon|XDMG", "Quiet Weapon|XDMG", "Loose Dagger"];
	const loot = {magicItems: [{type: "A", source: "XDMG", table: names.map((name, i) => ({min: i + 1, max: i + 1, item: name.includes("|") ? `{@item ${name}}` : name}))}, {type: "B", source: "XDMG", table: [{min: 1, max: 100, choose: {fromGeneric: ["+1 Weapon|XDMG", "Quiet Weapon|XDMG"]}}]}]};
	const official = [variant("+1 Weapon", {source: "XDMG"}), variant("Quiet Weapon", {source: "XDMG"}), variant("Loose Weapon", {source: "XDMG"})];
	const tables = async (contentPolicy, homebrew) => JSON.parse((await load(official, homebrew, {contentPolicy, loot})).res.gameTables.json).tables.loot[2024].magic.map(([, rows]) => rows.flatMap(r => r[2].items || r[2].variants));
	assert.deepEqual(await tables(null), [names, ["+1 Weapon|XDMG", "Quiet Weapon|XDMG"]]);
	assert.deepEqual(await tables(block("+1 Weapon", "XDMG")), [["Quiet Dagger|XDMG", "Quiet Weapon|XDMG", "Loose Dagger"], ["Quiet Weapon|XDMG"]]);
	assert.deepEqual((await tables(block("Loose Weapon", "XDMG")))[0], names.slice(0, 4));
	assert.deepEqual((await tables(block("+1 Weapon", "XPHB")))[0], names);
	// Another variant that nobody blocked can still make the item.
	assert.deepEqual((await tables(block("+1 Weapon", "XDMG"), [variant("Fake Weapon", {source: "XDMG", namePrefix: "+1 "}, {source: "HB"})]))[0], names.filter(n => n !== "+1 Weapon|XDMG"));
});

test("the treasure does not name a finished item whose only base item is blocked", async () => {
	const names = ["+1 Dagger|XDMG", "+1 Pike|XDMG", "+1 Pike", "+1 Old Sword|DMG", "+1 Old Sword"];
	const loot = {magicItems: ["XDMG", "DMG"].map(source => ({type: "A", source, table: names.map((name, i) => ({min: i + 1, max: i + 1, item: name.includes("|") ? `{@item ${name}}` : name}))}))};
	const old = more => ({name: "Old Sword", source: "HB", type: "M", weapon: true, ...more});
	const more = {_meta: {sources: ["HB", "HB2", "HB3"].map(json => ({json, full: json}))}, baseitem: [{name: "Pike", source: "HB2", type: "M", weapon: true}, old({edition: "classic"}), {...old({edition: "one"}), source: "HB2"}]};
	const official = [variant("+1 Weapon", {source: "XDMG"}), {...variant("+1 Weapon", {source: "DMG"}), source: "DMG"}];
	const build = async (entities, sources = [], own = more) => {
		const {idx, res} = await load(official, [], {contentPolicy: {mode: "blacklist", sources, entities}, loot, more: own});
		const {tables} = JSON.parse(res.gameTables.json);
		return {idx, tables, left: ["2024", "2014"].map(r => tables.loot[r].magic.flatMap(([, rows]) => rows.flatMap(row => row[2].items)))};
	};
	const base = (name, source) => ({kind: "baseitem", name, source});
	assert.deepEqual((await build([])).left, [names, names]);
	const pikes = await build([base("Pike", "HB2")]);
	assert.deepEqual(pikes.left, [names.filter(n => !n.includes("Pike")), names.filter(n => !n.includes("Pike"))]);
	// What the generator makes: other weapons stay, and none is a pike.
	const made = new Set(Array.from({length: 40}, (_, i) => hoardLoot({tables: {loot: {2024: {...pikes.tables.loot[2024], hoard: [{min: 0, max: 30, coins: {}, rows: [[1, 100, {magic: [["A", "1"]]}]]}]}}}, ruleset: "2024", idx: pikes.idx, rand: n => (i % n) + 1}, {cr: 1, level: 1}).entries.map(e => e.name)).flat());
	assert.ok(made.has("+1 Dagger") && ![...made].some(n => n.includes("Pike")), [...made].join());
	// A base item of the other rules version is no replacement. A name without a source is an item of the book of the table.
	assert.deepEqual((await build([base("Old Sword", "HB")])).left, [names.filter(n => n !== "+1 Old Sword|DMG"), names.filter(n => !n.includes("Old Sword"))]);
	assert.deepEqual((await build([base("Old Sword", "HB2")])).left, [names.slice(0, 4), names]);
	// Without its source, a base item is not there either. Another base item with the name can still make the item.
	assert.deepEqual((await build([], ["HB"])).left, [names.filter(n => n !== "+1 Old Sword|DMG"), names.filter(n => !n.includes("Old Sword"))]);
	assert.deepEqual((await build([base("Old Sword", "HB")], [], {...more, baseitem: [...more.baseitem, {...old({}), source: "HB3"}]})).left, [names, names]);
	// As in 5etools, a block of the pike as an item is the same.
	assert.deepEqual((await build([{...base("Pike", "HB2"), kind: "item"}])).left, pikes.left);
});

test("a 5etools blocklist blocks a magic variant", async () => {
	const {entities, skipped} = parseBlocklist({fileType: "content-blocklist", blocklist: [{displayName: "Quiet Weapon", hash: "x", category: "magicvariant", source: "TST"}]}, ["TST"]);
	assert.deepEqual([entities, skipped], [[{kind: "item", name: "Quiet Weapon", source: "TST"}], []]);
	const {idx} = await load([variant("Quiet Weapon"), variant("Loud Weapon")], [], {contentPolicy: {mode: "blacklist", sources: [], entities}});
	assert.deepEqual([...idx.magicvariants.keys()], ["loud weapon|tst"]);
});
