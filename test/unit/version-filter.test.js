// The version of the rules in the lists of the sheet: which entry shows under which rules, and what the default filter hides.
import {test} from "node:test";
import assert from "node:assert/strict";
import {itemVersions, spellVersions} from "../../shared/engine/rules-version.js";
import {listedRules, matchesRules, rulesDefault, rulesFilter, rulesHidden, withoutRules} from "../../client/src/lib/version-filter.js";
import {monsterListRows} from "../../server/data/monster-stat.js";
import {decodeMonsterList, monsterRow} from "../../client/src/lib/monster-list.js";

const books = new Map([["old", {edition: "2014"}], ["new", {edition: "2024"}], ["brew", {edition: null}]]);
const item = (name, source, more = {}) => ({name, source, ...more});
const idx = {
	sourceById: books,
	items: new Map([["rope|new", item("Rope", "NEW")]]),
	baseitems: new Map(),
	spells: new Map([["jolt|new", item("Jolt", "NEW")]]),
};

test("an item shows under the rules that its mark, its newer print or its book give it", () => {
	const cases = [
		[item("A", "NEW", {edition: "one"}), ["2024"]],
		[item("B", "OLD", {edition: "classic"}), ["2014"]],
		[item("Rope", "OLD", {reprintedAs: ["Rope|NEW"]}), ["2014"]],
		[item("C", "NEW"), ["2024"]],
		// Without a newer print, the 2024 rules can use an older item.
		[item("D", "OLD"), ["2014", "2024"]],
		// Homebrew without a clear version never disappears.
		[item("E", "BREW"), ["2014", "2024"]],
		// Neither version takes it: it shows under both rather than under none.
		[item("F", "NEW", {reprintedAs: ["Rope|NEW"]}), ["2014", "2024"]],
	];
	for (const [entry, versions] of cases) assert.deepEqual(itemVersions(idx, entry), versions, entry.name);
});

test("a spell shows under the rules of its book, and an old print only under the old rules", () => {
	assert.deepEqual(spellVersions(idx, item("Jolt", "NEW")), ["2024"]);
	assert.deepEqual(spellVersions(idx, item("Jolt", "OLD")), ["2014"]);
	assert.deepEqual(spellVersions(idx, item("Mist", "OLD")), ["2014", "2024"]);
});

test("the monster list marks old and new prints, and the book counts for the rest", () => {
	const monster = (name, source, more = {}) => ({k: `${name}|${source}`.toLowerCase(), name, source, ...more});
	const rows = monsterListRows([
		monster("Owl", "OLD", {reprintedAs: ["Owl|NEW"]}),
		monster("Owl", "NEW", {edition: "2024"}),
		monster("Bat", "OLD", {reprintedAs: ["Bat|GONE"]}),
		monster("Rat", "BREW"),
		monster("Elk", "NEW"),
	]);
	const versions = decodeMonsterList({monsters: rows}).map(m => [m.name, m.source, listedRules(m, books.get(m.source.toLowerCase())?.edition)]);
	assert.deepEqual(versions, [
		["Owl", "OLD", ["2014"]],
		["Owl", "NEW", ["2024"]],
		["Bat", "OLD", ["2014", "2024"]],
		["Rat", "BREW", ["2014", "2024"]],
		["Elk", "NEW", ["2024"]],
	]);
	assert.equal(monsterRow(decodeMonsterList({monsters: rows})[0]).name, "Owl");
});

const row = (name, ...rules) => ({name, values: {rules}});
const rows = [row("Old Owl", "2014"), row("New Owl", "2024"), row("Rat", "2014", "2024")];
const t = key => key;

test("the list starts with the rules of the character, in both directions", () => {
	for (const [ruleset, names] of [["2014", ["Old Owl", "Rat"]], ["2024", ["New Owl", "Rat"]]]) {
		assert.deepEqual(rows.filter(r => matchesRules(r, rulesDefault(ruleset).rules)).map(r => r.name), names);
	}
	assert.equal(rows.filter(r => matchesRules(r, undefined)).length, 3);
	assert.deepEqual(rulesDefault(undefined), {});
});

test("the filter group is there only when it makes a difference", () => {
	assert.equal(rulesFilter(rows, t, "2024").length, 1);
	assert.equal(rulesFilter([rows[2]], t, "2024").length, 0);
	assert.equal(rulesFilter(rows, t, undefined).length, 0);
});

test("the hint counts what only the rules filter hides", () => {
	const found = r => r.name.includes("Owl");
	assert.equal(rulesHidden(rows, rulesDefault("2024"), found), 1);
	assert.equal(rulesHidden(rows, {}, found), 0);
	assert.deepEqual(withoutRules({rules: {2024: "in"}, type: {beast: "in"}}), {type: {beast: "in"}});
});
