// Spells that a species, a feature or an item names, but that the data has in another book, in another spelling or not at all.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {newCharacter} from "../../shared/character.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {spellBoxes} from "../../shared/engine/spell-list.js";
import en from "../../client/src/i18n/en.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const daily = (...names) => [{ability: "wis", innate: {_: {daily: {"1e": names}}}}];
/** A fighter whose species gives these spells. */
function sheet (additionalSpells, {data = {}, char = {}} = {}) {
	const races = new Map(idx.races);
	races.set("testling|tst", {...idx.races.get("testling|tst"), additionalSpells});
	const own = {...idx, races, ...data};
	const result = evaluate({...newCharacter({ruleset: "2024", name: "A"}), species: {key: "testling|tst"}, levels: [{class: "fighter|tst", hp: null}], ...char}, own);
	const rows = (spellBoxes(result, own).other?.groups || []).flatMap(g => g.rows).map(r => r.key);
	const about = result.warnings.filter(w => /Spell$/.test(w.key));
	return {result, rows, about, missing: result.sheet.spellcasting.missing, resources: result.sheet.resources.filter(r => r.origin?.spell).map(r => r.name)};
}

test("homebrew names the wrong book, no book or another spelling: the character gets the spell", () => {
	const spells = new Map(idx.spells);
	spells.set("moss's veil|tst", {...idx.spells.get("veil|tst"), name: "Moss's Veil"});
	for (const ref of ["veil|xphb", "veil", "Veil|NOWHERE", "veil |tst"]) {
		const {rows, missing, resources, about} = sheet(daily(ref));
		assert.deepEqual([rows, missing, resources, about], [["veil|tst"], [], [idx.spells.get("veil|tst").name], []], ref);
	}
	for (const ref of ["moss\u2019s veil|xge", "moss's  veil"]) assert.deepEqual(sheet(daily(ref), {data: {spells}}).rows, ["moss's veil|tst"], ref);
});

test("a spell of a blocked source: the sheet names it with the source and the reason", () => {
	const sourceById = new Map(idx.sourceById).set("nbk", {id: "NbK", name: "Night Book", blocked: true});
	const {rows, missing, about, resources} = sheet(daily("beast of the moss|nbk"), {data: {sourceById}});
	assert.deepEqual(rows, []);
	assert.deepEqual(missing, [{key: "beast of the moss|nbk", name: "Beast of the Moss", source: "NbK", blocked: true, from: {type: "species", name: "Testling"}, usage: [{id: "longRest", count: 1}]}]);
	assert.deepEqual(about, [{key: "warn.blockedSpell", params: {spell: "Beast of the Moss", source: "NbK", from: "Testling"}}]);
	assert.deepEqual(resources, ["Beast of the Moss"], "the counter stays, with a readable name");
});

test("an unknown spell shows one time for each origin, with all its uses", () => {
	const {missing, about} = sheet([{known: {_: ["gone|zzz"]}, innate: {_: {daily: {1: ["gone|zzz"]}, will: ["gone|zzz"]}}, expanded: {s1: ["lost|zzz"]}}]);
	assert.deepEqual(missing.map(m => [m.name, m.source, m.blocked, m.usage.map(u => u.id)]), [["Gone", "ZZZ", false, ["known", "longRest", "will"]]]);
	assert.deepEqual(about.map(w => w.key), ["warn.unknownSpell"]);
	for (const w of about) assert.ok(w.key in en);
});

test("the spells of an item use the same search", () => {
	const items = new Map(idx.items);
	items.set("moss rod|tst", {name: "Moss Rod", source: "TST", type: "RD", attachedSpells: {charges: {1: ["veil", "gone|zzz"]}}, charges: 3});
	const {result, missing} = sheet(undefined, {data: {items}, char: {inventory: [{id: "i1", ref: "moss rod|tst", qty: 1, equipped: true}]}});
	assert.deepEqual(result.sheet.spellcasting.itemSpells.map(s => s.key), ["veil|tst"]);
	assert.deepEqual(missing.map(m => [m.name, m.from]), [["Gone", {type: "item", name: "Moss Rod"}]]);
});

test("without a missing spell the list is empty", () => {
	assert.deepEqual(sheet(undefined).missing, []);
});
