// Magic variants ("+1 Weapon") of homebrew. Most of them name their source only in `inherits`, as the books do.
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {fixtureIndex, tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {checkBrews} from "../../client/src/backend/static/site-content.js";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {DataService} from "../../server/datasvc.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {basesFor} from "../../shared/engine/loot-generator.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";

/** A variant with the source only in `inherits`. */
const variant = (name, inherits = {}, more = {}) => ({name, type: "GV|DMG", requires: [{weapon: true}], inherits: {namePrefix: `${name.split(" ")[0]} `, source: "HB", rarity: "rare", entries: ["A test."], ...inherits}, ...more});

/** The way of a homebrew file in each edition: the check of an upload, the data build, and the index of the page. */
async function load (magicvariant, {source = "HB", contentPolicy = null, dir = null, more = {}} = {}) {
	dir ||= (await fixtureIndex()).dir;
	const text = JSON.stringify({_meta: {sources: [{json: source, full: "Test Brew", abbreviation: "TB"}]}, magicvariant, ...more});
	const {brews, problems} = checkBrews([{name: "Brew", text}]);
	const res = await buildCompendium(new DataLoader({dir}), brews, () => {}, {contentPolicy});
	return {res, problems, idx: createIndex(JSON.parse(res.json)), report: res.report.brews.brew0 || {total: 0, rows: []}};
}
const sheetWith = (idx, key) => evaluate({...newCharacter({ruleset: "2024", name: "A"}), levels: [{class: "fighter|tst"}], inventory: [{id: "i", variant: key, base: "dagger|tst", qty: 1, equipped: true, attuned: true}]}, idx);
const itemWith = (idx, key) => sheetWith(idx, key).sheet.inventory[0];

test("a magic variant of homebrew counts with its source in `inherits`, in `source`, or in both", async () => {
	const {idx, problems, res} = await load([variant("Quiet Weapon"), variant("Loud Weapon", {}, {source: "HB"}), variant("Odd Weapon", {source: undefined}, {source: "HB"})]);
	assert.deepEqual([problems, res.warnings], [[], []]);
	for (const [key, name] of [["quiet weapon|hb", "Quiet Dagger"], ["loud weapon|hb", "Loud Dagger"], ["odd weapon|hb", "Odd Dagger"]]) {
		const item = itemWith(idx, key);
		assert.deepEqual([item?.name, item?.source], [name, "HB"], key);
	}
	assert.equal(itemWith(idx, "+1 weapon|tst").name, "+1 Dagger", "the official one keeps its key");
});

test("a magic variant with the source of others stays out, and so does one with a wrong form", async () => {
	const names = ["Foreign Weapon", "Taken Weapon", "Nameless Source", "List Source", "Text Weapon", "Null Weapon", "Bare Weapon", "constructor"];
	const list = [
		variant("Foreign Weapon", {source: "TST"}), variant("Taken Weapon", {}, {source: "TST"}), variant("Nameless Source", {source: null}), variant("List Source", {source: ["HB"]}),
		{...variant("Text Weapon"), inherits: "HB"}, {...variant("Null Weapon"), inherits: null}, {name: "Bare Weapon"}, {name: "constructor", inherits: {source: "constructor"}}, 7, null, "HB",
	];
	const {idx, report} = await load([...list, variant("Quiet Weapon")]);
	const kept = idx.bundle.magicvariant.map(v => v.name);
	assert.ok(kept.includes("Quiet Weapon"));
	assert.deepEqual(names.filter(n => kept.includes(n)), []);
	assert.deepEqual(report, {total: 0, rows: []});
	// The data build checks it again: a file of the server edition can be older than its checks.
	const {dir} = await fixtureIndex();
	const again = await buildCompendium(new DataLoader({dir}), [{id: "b", name: "Brew", data: {_meta: {sources: [{json: "HB"}]}, magicvariant: list}}], () => {});
	assert.deepEqual(again.bundle.magicvariant.map(v => v.name), ["+1 Weapon"]);
});

test("an upload names the magic variants that it leaves out", async () => {
	const service = new DataService({store: null, cfg: {maxHomebrewMb: 1}});
	const upload = magicvariant => service.validateHomebrew(JSON.stringify({_meta: {sources: [{json: "HB"}]}, magicvariant}));
	const {data, count, leftOut} = upload([variant("Quiet Weapon"), variant("Foreign Weapon", {source: "DMG"})]);
	assert.deepEqual([data.magicvariant.map(v => v.name), count, leftOut], [["Quiet Weapon"], 1, {n: 1, names: ["Foreign Weapon"]}]);
});

test("homebrew cannot use a source that only an official magic variant has", async () => {
	const dir = await writeFixtures(await tempDir("ledger-variants-"));
	await fs.writeFile(path.join(dir, "data", "magicvariants.json"), JSON.stringify({magicvariant: [variant("+1 Weapon", {source: "OnlyHere"})]}));
	const {res, idx} = await load([variant("Fake Weapon", {source: "ONLYHERE"})], {source: "onlyhere", dir});
	assert.match(res.warnings.join(), /"onlyhere" collides with an official source/);
	assert.deepEqual(idx.bundle.magicvariant.map(v => v.name), ["+1 Weapon"]);
	assert.equal(res.report.brews.brew0.rows[0].code, "clash");
});

test("the blocks of the admin and the source list use the source of a magic variant", async () => {
	const list = [variant("Quiet Weapon"), variant("Loud Weapon", {}, {source: "HB"}), variant("Mixed Weapon", {source: "TST"}, {source: "HB"})];
	const names = async (mode, sources) => (await load(list, {contentPolicy: {mode, sources, entities: []}})).idx.bundle.magicvariant.map(v => v.name);
	assert.deepEqual(await names("blacklist", ["other"]), ["+1 Weapon", "Quiet Weapon", "Loud Weapon", "Mixed Weapon"]);
	assert.deepEqual(await names("blacklist", ["hb"]), ["+1 Weapon"]);
	assert.deepEqual(await names("blacklist", ["tst"]), ["Quiet Weapon", "Loud Weapon"]);
	assert.deepEqual(await names("whitelist", ["tst"]), ["+1 Weapon"]);
	assert.deepEqual(await names("whitelist", ["hb"]), ["Quiet Weapon", "Loud Weapon"]);
	// Without the source in the list, neither the admin nor a player could switch it off or on.
	const {res} = await load([variant("Quiet Weapon")]);
	const entry = res.sources.find(s => s.id === "HB");
	assert.deepEqual([entry?.name, entry?.group, entry?.abbreviation, entry?.counts, entry?.monstersOnly], ["Test Brew", "homebrew", "TB", {magicvariant: 1}, false]);
	assert.equal("magicvariant" in res.sources.find(s => s.id === "TST").counts, false);
});

/* The data check. */

const rows = report => report.rows.map(r => [r.code, r.field, r.value, r.n]);

test("the data check gives the same notes for `inherits` as for an item", async () => {
	const values = {resist: ["fire", "unknown word"], conditionImmune: "charmed", charges: {a: 1}, weight: "3 lb.", mystery: 1};
	const {report, idx} = await load([variant("Quiet Weapon", values)], {more: {item: [{name: "Quiet Ring", source: "HB", rarity: "rare", entries: ["A test."], ...values}]}});
	const of = kind => rows({rows: report.rows.filter(r => r.kind === kind)});
	assert.deepEqual(of("magicvariant"), [["shape", "charges", undefined, 1], ["field", "mystery", undefined, 1], ["value", "resist", "unknown word", 1]]);
	assert.deepEqual(of("magicvariant"), of("item"));
	assert.deepEqual(report.rows.find(r => r.kind === "magicvariant").names, ["Quiet Weapon"]);
	// The sheet gets the known values, and it names the others.
	const {sheet, warnings} = sheetWith(idx, "quiet weapon|hb");
	assert.deepEqual([sheet.resist, sheet.inventory[0].name], [["fire"], "Quiet Dagger"]);
	assert.deepEqual(warnings.filter(w => w.key === "warn.data").map(w => [w.params.name, w.params.field, w.params.value]), [["Quiet Dagger", "resist", "unknown word"], ["Quiet Dagger", "charges", ""]]);
});

test("the usual fields of a magic variant give no note", async () => {
	const {report} = await load([variant("Quiet Weapon", {nameSuffix: " of Rest", nameRemove: "x", bonusWeapon: "+1", valueExpression: "[[value]] * 2", weightMult: 2, propertyAdd: ["T"], lootTables: ["A"], tier: "major"}, {excludes: {property: ["2H"]}, ammo: true})]);
	assert.deepEqual(report, {total: 0, rows: []});
});

test("no wrong form of a field of a magic variant stops the check, the sheet or the treasure", async () => {
	const BAD = ["text", 7, true, null, {}, [], [null], ["x"], [7], [{}], {a: null}, {choose: {from: "x"}}, {toString: 1, valueOf: 1}, {length: 3}];
	const INNER = ["namePrefix", "nameSuffix", "source", "entries", "rarity", "reqAttune", "resist", "immune", "conditionImmune", "vulnerable", "ability", "modifySpeed", "property", "mastery", "type", "ac", "weight", "charges", "recharge", "attachedSpells", "bonusWeapon", "bonusAc", "light", "strength", "dmg1", "baseItem", "packContents", "containerCapacity", "toString", "constructor", "_check"];
	const OUTER = ["inherits", "requires", "excludes", "type", "entries", "edition", "_check"];
	const list = [];
	for (const [i, bad] of BAD.entries()) {
		for (const f of INNER) list.push(variant(`Odd${i} in ${f}`, {[f]: bad}, {source: "HB"}));
		for (const f of OUTER) list.push(variant(`Odd${i} out ${f}`, {}, {source: "HB", [f]: bad}));
	}
	const {idx, problems, report} = await load(list);
	assert.deepEqual(problems, []);
	assert.ok(report.total > 30, `${report.total} notes`);
	const own = [...idx.magicvariants].filter(([, v]) => v.name.startsWith("Odd"));
	assert.equal(own.length, list.length);
	for (const [key, v] of own) {
		let sheet;
		assert.doesNotThrow(() => (sheet = sheetWith(idx, key).sheet), v.name);
		assert.equal(typeof sheet.inventory[0]?.name, "string", v.name);
		assert.notEqual(typeof sheet.inventory[0].source, "object", v.name);
		assert.doesNotThrow(() => basesFor(idx, v, "2024"), v.name);
	}
});
