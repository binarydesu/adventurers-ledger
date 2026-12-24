import test from "node:test";
import assert from "node:assert/strict";
import {sourcesOfEdition, addSources} from "../../shared/engine/sources.js";
import {SOURCE_ABBREVIATIONS, SOURCE_NAMES} from "../../shared/source-names.js";
import {sourceText} from "../../client/src/lib/source-text.js";

const SOURCES = [
	{id: "PHB", group: "core", edition: "2014"},
	{id: "XPHB", group: "core", edition: "2024"},
	{id: "MIXED", group: "supplement", edition: "both"},
	{id: "UA2024", group: "ua", edition: "2024"},
	{id: "BREW24", group: "homebrew", edition: "2024"},
	{id: "OLDBREW", group: "homebrew", edition: null},
	// The admin page marks every source outside the allow list as blocked. The buttons must still check it.
	{id: "UNLISTED", group: "supplement", edition: "2024", blocked: true},
];

test("sourcesOfEdition: every source of that year, with mixed ones, without Unearthed Arcana", () => {
	assert.deepEqual(sourcesOfEdition(SOURCES, "2024"), ["XPHB", "MIXED", "BREW24", "UNLISTED"]);
	assert.deepEqual(sourcesOfEdition(SOURCES, "2014"), ["PHB", "MIXED"]);
	assert.deepEqual(sourcesOfEdition(null, "2024"), []);
});

test("addSources: checks more sources and keeps each once, whatever its case", () => {
	assert.deepEqual(addSources(["phb"], ["PHB", "XPHB"]), ["phb", "XPHB"]);
	assert.deepEqual(addSources(null, ["XPHB"]), ["XPHB"]);
});

test("every source has a readable name and a short name", () => {
	for (const [id, name] of Object.entries(SOURCE_NAMES)) assert.ok(!/[${}]/.test(name), `${id}: ${name}`);
	for (const id of Object.keys(SOURCE_ABBREVIATIONS)) assert.ok(Object.hasOwn(SOURCE_NAMES, id), `${id} has no name`);
	const idx = {sourceById: new Map([["xphb", {abbreviation: "PHB'24"}], ["tst", {abbreviation: null}]])};
	assert.deepEqual(["XPHB", "TST", "Gone"].map(id => sourceText(idx, id)), ["PHB'24", "TST", "Gone"]);
});
