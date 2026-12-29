import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {compareRows, partsOf} from "../../client/src/lib/compare.js";
import {picturesFor} from "../../client/src/lib/pictures.js";

test("compare: the same trait of two variants stands in one row", async () => {
	const {idx} = await fixtureIndex();
	const column = k => ({facts: [["Speed", "30 ft."], ["Size", k.includes("ember") ? "M" : "S"]], parts: partsOf(idx, "race", idx.races.get(k))});
	const rows = compareRows([column("forkling; ember legacy|tst"), column("forkling; frost legacy|tst")]);
	assert.deepEqual(rows.facts.map(r => [r.key, r.equal]), [["Speed", true], ["Size", false]]);
	assert.deepEqual(rows.parts.map(r => [r.title.name, r.equal, r.cells.length]), [["Fork Legacy", false, 2], ["Forked Tongue", true, 2]]);
	assert.deepEqual(rows.parts[0].cells, [["You resist fire."], ["You resist cold."]]);
});

test("compare: subclasses and classes line up by level, in the order of the levels", async () => {
	const {idx} = await fixtureIndex();
	const parts = [...idx.classes.values()].slice(0, 3).map(c => ({facts: [], parts: partsOf(idx, "class", c)}));
	const levels = compareRows(parts).parts.map(r => r.title.level);
	assert.ok(levels.length > 1);
	assert.deepEqual(levels, [...levels].sort((a, b) => a - b));
	assert.equal(new Set(levels).size, levels.length);
	const sub = [...idx.subclasses.values()].find(s => partsOf(idx, "subclass", s).length);
	assert.ok(partsOf(idx, "subclass", sub)[0].entries[0].name);
});

test("compare: loose texts, missing traits and broken entries", () => {
	const a = partsOf({}, "feat", {entries: ["Text", {type: "entries", name: "Bonus; Red", entries: ["x"]}, null, 5]});
	assert.deepEqual(a.map(p => p.key), ["text", "trait:bonus"]);
	const rows = compareRows([{facts: [], parts: a}, {facts: [], parts: []}]);
	assert.deepEqual(rows.parts.map(r => [r.cells[1], r.equal]), [[null, false], [null, false]]);
	assert.deepEqual(partsOf({}, "race", null), []);
	assert.deepEqual(partsOf({}, "race", {}), []);
});

test("pictures: a variant and an old print use the picture of their species", async () => {
	const {idx} = await fixtureIndex();
	const of = k => picturesFor(idx, "race", idx.races.get(k) || idx.subraces.get(k));
	assert.deepEqual(of("testling|tst"), {paths: ["races/TST/Testling.png"], of: null});
	assert.deepEqual(of("forkling; ember legacy|tst").of, {name: "Forkling", source: "TST"});
	assert.equal(of("forkling; ember legacy|tst").paths.length, 2);
	assert.deepEqual(of("forkling|ts1").of, {name: "Forkling", source: "TST"});
	assert.deepEqual(of("oldling (high)|ts1").paths, ["races/TS1/Oldling.png"]);
	assert.deepEqual(picturesFor(idx, "race", {name: "Nobody", source: "X"}).paths, []);
	assert.deepEqual(picturesFor(idx, "feat", {name: "Testling", source: "X"}).paths, [], "only a species borrows a picture");
	assert.deepEqual(picturesFor(null, "race", {name: "Testling"}).paths, []);
});
