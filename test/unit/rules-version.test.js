// Which entries and books belong to the 2014 rules and to the 2024 rules. All names are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {createIndex, getEntity} from "../../shared/engine/data-index.js";
import {bookVersion, entryFits, fitsRuleset, isBookOf, isNewerBook, isSoldIn, spellFitsRuleset} from "../../shared/engine/rules-version.js";

const SOURCES = [{id: "OLD", edition: "2014"}, {id: "NEW", edition: "2024"}, {id: "BREW", edition: null}, {id: "MIX", edition: "both"}];
const reprinted = (name, uid) => ({name, source: "OLD", reprintedAs: [uid]});
const idx = createIndex({
	sources: SOURCES,
	race: [{name: "Marked", source: "NEW", edition: "one"}, {name: "Unmarked", source: "NEW"}],
	background: [{name: "Unmarked", source: "NEW"}],
	optionalfeature: [{name: "Unmarked", source: "NEW"}],
	spell: [{name: "Spark", source: "OLD"}, {name: "Spark", source: "NEW"}, {name: "Glow", source: "OLD"}, {name: "Hum", source: "BREW"}],
});
/** The rules versions that an entry of a kind belongs to. */
const versionsOf = (kind, ent) => ["2014", "2024"].filter(ruleset => entryFits(idx, ent, kind, ruleset)).join(" ");

test("a mark decides alone, for each kind of entry", () => {
	for (const kind of ["race", "class", "feat", "background", "optionalfeature"]) {
		assert.equal(versionsOf(kind, {name: "A", source: "OLD", edition: "one"}), "2024", kind);
		assert.equal(versionsOf(kind, {name: "A", source: "NEW", edition: "classic"}), "2014", kind);
		assert.equal(versionsOf(kind, null), "", kind);
	}
});

test("homebrew without a mark is in both versions, but a feat needs a category for the 2024 rules", () => {
	for (const kind of ["race", "class", "background", "optionalfeature"]) assert.equal(versionsOf(kind, {name: "A", source: "BREW"}), "2014 2024", kind);
	assert.equal(versionsOf("feat", {name: "A", source: "BREW"}), "2014");
	assert.equal(versionsOf("feat", {name: "A", source: "BREW", category: "O"}), "2014 2024");
});

test("without a mark, a 2024 book keeps feats, backgrounds and options out of the 2014 rules", () => {
	for (const kind of ["feat", "background", "optionalfeature"]) assert.equal(versionsOf(kind, {name: "A", source: "NEW"}), "2024", kind);
	assert.equal(versionsOf("race", {name: "A", source: "NEW"}), "2014 2024");
});

test("the 2024 rules leave out an older entry that has a new print", () => {
	assert.equal(versionsOf("race", reprinted("A", "Marked|NEW")), "2014");
	assert.equal(versionsOf("race", reprinted("A", "Unmarked|NEW")), "2014 2024", "a species needs a new print with a mark");
	assert.equal(versionsOf("race", reprinted("A", "Gone|NEW")), "2014 2024", "the data does not have the new print");
	assert.equal(versionsOf("background", reprinted("A", "Unmarked|NEW")), "2014");
	assert.equal(versionsOf("background", {...reprinted("A", "Unmarked|NEW"), ability: [{str: 1}]}), "2014 2024");
	assert.equal(versionsOf("optionalfeature", reprinted("A", "Unmarked|NEW")), "2014");
	assert.equal(getEntity(idx, "race", "marked|new").name, "Marked");
});

test("a custom background without a mark is that of the 2014 rules", () => {
	assert.equal(versionsOf("background", {name: "Custom", source: "BREW", _custom: true}), "2014");
});

test("a spell belongs to the version of its book, and the 2024 rules prefer the new print", () => {
	const fitting = ruleset => [...idx.spells.values()].filter(spell => spellFitsRuleset(idx, spell, ruleset)).map(s => `${s.name} ${s.source}`);
	assert.deepEqual(fitting("2014"), ["Spark OLD", "Glow OLD", "Hum BREW"]);
	assert.deepEqual(fitting("2024"), ["Spark NEW", "Glow OLD", "Hum BREW"]);
});

test("the version of a book, and which books are too new for the 2014 rules", () => {
	assert.deepEqual(["old", "NEW", "BREW", "MIX", "GONE"].map(source => bookVersion(idx, source)), ["2014", "2024", null, "both", null]);
	assert.deepEqual(["OLD", "NEW", "BREW", "MIX"].map(source => isBookOf(idx, source, "2014")), [true, false, true, true]);
	assert.deepEqual(["OLD", "NEW", "BREW", "MIX"].map(source => isBookOf(idx, source, "2024")), [false, true, false, false]);
	assert.deepEqual([isNewerBook("2024", "2014"), isNewerBook("2024", "2024"), isNewerBook("2014", "2024"), isNewerBook(null, "2014")], [true, false, false, false]);
});

test("the mark alone, for lists that do not look at books", () => {
	assert.deepEqual(["2014", "2024"].map(ruleset => fitsRuleset({edition: "one"}, ruleset)), [false, true]);
	assert.deepEqual(["2014", "2024"].map(ruleset => fitsRuleset({edition: "classic"}, ruleset)), [true, false]);
	assert.deepEqual(["2014", "2024"].map(ruleset => fitsRuleset({}, ruleset)), [true, true]);
	assert.equal(fitsRuleset(null, "2014"), false);
});

test("a shop sells an unmarked item of a 2024 book only for the 2024 rules, and no item with a new print", () => {
	const context = ruleset => ({ruleset, exists: uid => uid === "New Rope|NEW", yearOf: source => bookVersion(idx, source)});
	const soldIn = item => ["2014", "2024"].filter(ruleset => isSoldIn(item, context(ruleset))).join(" ");
	assert.equal(soldIn({name: "New Rope", source: "NEW"}), "2024");
	assert.equal(soldIn(reprinted("Rope", "New Rope|NEW")), "2014");
	assert.equal(soldIn(reprinted("Rope", "Gone|NEW")), "2014 2024");
	assert.equal(soldIn({name: "Rope", source: "BREW"}), "2014 2024");
});
