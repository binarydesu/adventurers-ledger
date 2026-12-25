// Magic variants ("+1 Weapon") of homebrew. Most of them name their source only in `inherits`, as the books do.
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {fixtureIndex, tempDir} from "../helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {checkBrews} from "../../client/src/backend/static/site-content.js";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {DataService} from "../../server/datasvc.js";
import {createIndex} from "../../shared/engine/data-index.js";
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
