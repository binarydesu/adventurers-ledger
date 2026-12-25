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
import {resolveItem} from "../../shared/engine/items.js";

/** A variant with the source only in `inherits`, as most of them have it. */
const variant = (name, inherits = {}, more = {}) => ({name, type: "GV|DMG", requires: [{weapon: true}], inherits: {namePrefix: `${name.split(" ")[0]} `, source: "TST", rarity: "rare", entries: ["A test."], ...inherits}, ...more});

/** The data build with these official variants and these of one homebrew file with the source HB. */
async function load (official, homebrew = [], {contentPolicy = null, more = {}} = {}) {
	const dir = await writeFixtures(await tempDir("ledger-variants-"));
	await fs.writeFile(path.join(dir, "data", "magicvariants.json"), JSON.stringify({magicvariant: official}));
	const brews = homebrew.length || Object.keys(more).length ? [{id: "b", name: "Brew", data: {_meta: {sources: [{json: "HB", full: "Test Brew"}]}, magicvariant: homebrew, ...more}}] : [];
	const res = await buildCompendium(new DataLoader({dir}), brews, () => {}, {contentPolicy});
	return {res, report: res.report, idx: createIndex(JSON.parse(res.json))};
}
const dagger = (idx, key) => resolveItem(idx, {variant: key, base: "dagger|tst"});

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
