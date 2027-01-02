import {test} from "node:test";
import assert from "node:assert/strict";
import {applyCopy, resolveCopies, expandVersions, isLinearRegex, splitByTags} from "../../server/data/copy.js";
import {safeJsonParse, DataError} from "../../server/data/sanitize.js";

test("_copy inherits and applies _mod operations", () => {
	const parent = {name: "Base", source: "A", entries: [{name: "One", entries: ["x"]}, {name: "Two", entries: ["the fire burns"]}], page: 5};
	const child = {name: "Child", source: "B", _copy: {name: "Base", source: "A", _mod: {
		entries: [{mode: "replaceArr", replace: "One", items: {name: "Uno", entries: ["y"]}}, {mode: "appendArr", items: "tail"}, {mode: "replaceTxt", replace: "fire", with: "ice"}],
	}}};
	const out = applyCopy(parent, child);
	assert.equal(out.name, "Child");
	assert.equal(out.page, undefined, "page is preserve-only");
	assert.equal(out.entries[0].name, "Uno");
	assert.equal(out.entries.at(-1), "tail");
	assert.deepEqual(out.entries[1].entries, ["the ice burns"]);
	assert.equal(parent.entries[0].name, "One", "parent untouched");
});

test("replaceTxt does not touch text inside tags", () => {
	const out = applyCopy({name: "P", source: "A", entries: ["fire and {@spell fire bolt}"]}, {name: "C", source: "A", _copy: {name: "P", source: "A", _mod: {entries: {mode: "replaceTxt", replace: "fire", with: "ice"}}}});
	assert.equal(out.entries[0], "ice and {@spell fire bolt}");
});

test("dangerous regexes in _mod are ignored instead of hanging", () => {
	const t0 = Date.now();
	const out = applyCopy({name: "P", source: "A", entries: ["a".repeat(5000) + "!"]}, {name: "C", source: "A", _copy: {name: "P", source: "A", _mod: {entries: {mode: "replaceTxt", replace: "(a+)+$", with: "x"}}}});
	assert.ok(Date.now() - t0 < 5000, "a pattern that hangs takes far longer");
	assert.ok(out.entries[0].startsWith("aaa"));
});

/** A copy with one `_mod` for its entries, as from a homebrew file. */
const brewCopy = (entry, mods, warnings) => applyCopy({name: "P", source: "A", _brew: "b", entries: [entry]}, {name: "C", source: "A", _brew: "b", _copy: {name: "P", source: "A", _mod: {entries: mods}}}, warnings);

test("homebrew patterns with many alternatives count as plain text", () => {
	const t0 = Date.now();
	const text = `${"a".repeat(60)}X`;
	assert.equal(brewCopy(text, {mode: "replaceTxt", replace: `${"(a|a)".repeat(30)}b`, with: "x"}).entries[0], text);
	assert.ok(Date.now() - t0 < 5000, "a pattern that hangs takes far longer");
	for (const p of [`${"(a|a)".repeat(30)}b`, `${"(?:a|a)".repeat(12)}`, `${"((a|b)|c)".repeat(5)}`, `${"(a|)".repeat(20)}`]) assert.equal(isLinearRegex(p), false, p);
	// The patterns of the official data and usual homebrew still work.
	for (const p of ["(^| )mage", "(Acid|Cold|Fire|Lightning|Poison) Breath", "(?:cat|dog) and (?:cat|dog)", "[|(]a\\|b", "the target"]) assert.equal(isLinearRegex(p), true, p);
	assert.equal(brewCopy("Cold Breath and Fire Breath", {mode: "replaceTxt", replace: "(Acid|Cold|Fire) Breath", with: "$1 Gaze"}).entries[0], "Cold Gaze and Fire Gaze");
});

test("a homebrew replacement gives the same text as the browser, up to a limit", () => {
	const cases = [["mage", "$&$$", "a mage"], ["(^| )mage", "$1horned $2", "a mage"], ["(a)(b)", "$2$1$10$01$0$", "abab"], ["x", "", "axbx"], ["(q)|b", "[$1]", "abc"]];
	for (const [replace, by, text] of cases) assert.equal(brewCopy(text, {mode: "replaceTxt", replace, with: by}).entries[0], text.replace(new RegExp(replace, "g"), by), `${replace} -> ${by}`);
	assert.equal(brewCopy("a {@spell a}", {mode: "replaceTxt", replace: "a", with: "b"}).entries[0], "b {@spell a}");
	// Twenty-two steps that each double the text.
	const warnings = [];
	const doubled = brewCopy("a".repeat(60), Array.from({length: 22}, () => ({mode: "replaceTxt", replace: "a", with: "$&$&", tagInsensitive: true})), warnings);
	assert.ok(doubled.entries[0].length <= 50_000);
	assert.match(warnings[0], /the text gets too long/);
	assert.match(doubled._copyIssue, /too long/);
	assert.equal(brewCopy("ab", {mode: "replaceTxt", replace: "a", with: "$'$`"}).entries[0], "$'$`b", "the text around a match is not inserted");
	// A text that is long already can still change, as long as it does not grow.
	assert.equal(brewCopy("a".repeat(60_000), {mode: "replaceTxt", replace: "a", with: "b"}).entries[0], "b".repeat(60_000));
});

test("resolveCopies handles chains, cycles and missing parents", () => {
	const warnings = [];
	const list = [
		{name: "A", source: "S", v: 1},
		{name: "B", source: "S", _copy: {name: "A", source: "S"}},
		{name: "C", source: "S", _copy: {name: "B", source: "S"}},
		{name: "X", source: "S", _copy: {name: "Y", source: "S"}},
		{name: "Y", source: "S", _copy: {name: "X", source: "S"}},
		{name: "M", source: "S", _copy: {name: "Missing", source: "S"}},
	];
	const id = e => `${e.name}|${e.source}`;
	const out = resolveCopies(list, id, c => `${c.name}|${c.source}`, warnings);
	assert.equal(out.find(e => e.name === "C").v, 1);
	assert.ok(warnings.some(w => /Circular/.test(w)));
	assert.ok(warnings.some(w => /not found/.test(w)));
});

test("_versions expand into variants", () => {
	const parent = {name: "Dragonkin", source: "S", resist: ["fire"], entries: [{name: "Ancestry", entries: ["choose"]}], _versions: [{_abstract: {name: "Dragonkin ({{color}})", source: "S", _mod: {entries: {mode: "removeArr", names: "Ancestry"}}}, _implementations: [{_variables: {color: "Red"}}, {_variables: {color: "Blue"}}]}]};
	const vers = expandVersions(parent);
	assert.deepEqual(vers.map(v => v.name), ["Dragonkin (Red)", "Dragonkin (Blue)"]);
	assert.equal(vers[0].entries.length, 0);
	assert.equal(vers[0]._versionOf.name, "Dragonkin");
});

test("a list between the variables of a version is a field of the version", () => {
	const color = (name, type) => ({_variables: {color: name, resist: [type]}});
	const parent = {name: "Dragonkin", source: "S", resist: [{choose: {from: ["fire", "cold"]}}], entries: [], _versions: [
		{_abstract: {name: "Dragonkin ({{color}})", source: "S"}, _implementations: [color("Red", "fire"), {...color("Blue", "cold"), resist: ["acid"]}]},
	]};
	assert.deepEqual(expandVersions(parent).map(v => [v.name, v.resist]), [["Dragonkin (Red)", ["fire"]], ["Dragonkin (Blue)", ["acid"]]]);
});

test("splitByTags handles nesting", () => {
	assert.deepEqual(splitByTags("a {@b x {@i y}} c"), ["a ", "{@b x {@i y}}", " c"]);
});

test("safeJsonParse strips prototype keys and limits depth", () => {
	const obj = safeJsonParse('{"__proto__": {"polluted": 1}, "a": {"constructor": {"prototype": {"x": 1}}, "ok": 1}}');
	assert.equal(({}).polluted, undefined);
	assert.equal(Object.prototype.hasOwnProperty.call(obj, "__proto__"), false);
	assert.equal(obj.a.ok, 1);
	assert.equal(obj.a.constructor, Object);
	assert.throws(() => safeJsonParse("[".repeat(200) + "]".repeat(200), {maxDepth: 64}), DataError);
	assert.throws(() => safeJsonParse("{bad"), DataError);
});
