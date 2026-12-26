// The roll tables that a DM makes: how the app reads the text of the form, and what it does not take.
import test from "node:test";
import assert from "node:assert/strict";
import {DM_TABLE_LIMITS, dieOf, parseDmTable, readTableText, tableText} from "../../shared/dm-tables.js";
import {ROLL_TEXT_MAX, lineText} from "../../shared/roll-table.js";

/** The lines as [min, max, text], or the problem. */
const read = text => {
	const {lines, problem} = readTableText(text);
	return problem || lines.map(l => [l.min, l.max, l.text]);
};

test("without numbers, each line counts once and the die has the number of lines", () => {
	const {lines, numbered, problem} = readTableText("A storm\n\n  Bandits \r\nWolves\nA fair\tday\nNothing\nA ghost\n");
	assert.deepEqual([problem, numbered, dieOf(lines)], [null, false, "d6"]);
	assert.deepEqual(lines.map(l => [l.min, l.max, l.text]), [[1, 1, "A storm"], [2, 2, "Bandits"], [3, 3, "Wolves"], [4, 4, "A fair day"], [5, 5, "Nothing"], [6, 6, "A ghost"]]);
});

test("with ranges, the die has the highest number", () => {
	const {lines, numbered} = readTableText("1-3 Bandits\n4–7: Wolves\n8 Nothing");
	assert.deepEqual([numbered, dieOf(lines), lines[1]], [true, "d8", {min: 4, max: 7, text: "Wolves"}]);
	assert.deepEqual(read("01-05\tA\n06 — 99. B\n00 C"), [[1, 5, "A"], [6, 99, "B"], [100, 100, "C"]]);
	assert.deepEqual(read("51-00 B\n01-50 A"), [[51, 100, "B"], [1, 50, "A"]], "the order of the lines is free");
	assert.deepEqual(read("1-6 Always the same"), [[1, 6, "Always the same"]]);
});

test("numbers of a list count, and a number that belongs to the text stays there", () => {
	const two = [[1, 1, "A"], [2, 2, "B"]];
	for (const text of ["1. A\n2. B", "1) A\n2) B", "1: A\n2: B", "1 - A\n2 - B", "1\tA\n2\tB", "1 A\n2 B"]) assert.deepEqual(read(text), two, text);
	assert.deepEqual(read("3 wolves\n2 bears"), [[1, 1, "3 wolves"], [2, 2, "2 bears"]]);
	assert.deepEqual(read("1 wolf\nA bear"), [[1, 1, "1 wolf"], [2, 2, "A bear"]]);
	assert.deepEqual(read("3.5 gold\n10:30, a bell\n5-foot hole\n2d4 rats\n12345 bees").map(x => x[2]), ["3.5 gold", "10:30, a bell", "5-foot hole", "2d4 rats", "12345 bees"]);
});

test("a gap, an overlap and other mistakes have a problem with the place", () => {
	for (const [text, problem] of [
		["1-3 A\n5-6 B", {why: "gap", n: 4}],
		["1-3 A\n6 B", {why: "gaps", from: 4, to: 5}],
		["2. A\n3. B", {why: "gap", n: 1}],
		["1-3 A\n3-6 B", {why: "overlap", n: 3, line: 1, other: 2}],
		["1-6 A\n2-3 B\n4-6 C", {why: "overlap", n: 2, line: 1, other: 2}],
		["1-3 A\n\nB", {why: "noNumber", line: 2, other: 1}],
		["A\n2-4 wolves", {why: "noNumber", line: 1, other: 2}],
		["3-1 A\n4-6 B", {why: "order", line: 1, from: 3, to: 1}],
		["0-3 A\n4-6 B", {why: "low", line: 1}],
		["1-3 A\n4-6", {why: "noText", line: 2}],
		["1-999 A\n1000-1001 B", {why: "high", line: 2, max: 1000}],
		["A", {why: "tooFew"}],
		[`A\n${"x".repeat(ROLL_TEXT_MAX + 1)}`, {why: "tooLong", line: 2, n: 301, max: 300}],
		["A\n".repeat(101), {why: "tooMany", n: 101, max: 100}],
	]) assert.deepEqual(read(text), problem, text.slice(0, 40));
	assert.deepEqual(readTableText("A\n".repeat(100)).problem, null);
	for (const empty of ["", " \n ", null, undefined]) assert.deepEqual(readTableText(empty).lines, []);
});

test("the text of a stored table gives the same table again", () => {
	for (const [text, back] of [["A\nB", "A\nB"], ["1. A\n2. B", "A\nB"], ["3 wolves\n2 bears", "3 wolves\n2 bears"], ["1-3 A\n4 B", "1-3 A\n4. B"], ["1. 1 wolf\n2. 2 bears", "1. 1 wolf\n2. 2 bears"], ["2. B\n1. A", "2. B\n1. A"], ["1-2: - A\n3-4 B", "1-2. - A\n3-4. B"], ["1. 2-4 wolves\n2. 5-6 bears", "1. 2-4 wolves\n2. 5-6 bears"]]) {
		const {lines, problem} = readTableText(text);
		assert.equal(problem, null, text);
		assert.equal(tableText(lines), back);
		assert.deepEqual(readTableText(back).lines, lines);
	}
});

test("the server takes only a whole table, and only its fields", () => {
	const line = {min: 1, max: 2, text: " A\tstorm "};
	assert.deepEqual(parseDmTable({name: " Rumors ", lines: [{...line, extra: 1}], secret: true}), {name: "Rumors", lines: [{min: 1, max: 2, text: "A storm"}]});
	assert.deepEqual(parseDmTable(parseDmTable({name: "x", lines: [line]})), {name: "x", lines: [{...line, text: "A storm"}]});
	const t = lines => ({name: "x", lines});
	for (const bad of [null, [], "x", {}, {name: "x"}, {name: "", lines: [line]}, {name: "x".repeat(81), lines: [line]}, {name: 5, lines: [line]}, t("A"), t([]), t([null]), t([{...line, min: "1"}]), t([{...line, max: 2.5}]), t([{...line, text: null}]), t([{...line, text: " "}]), t([{...line, text: "x".repeat(301)}]), t([line, line]), t([{...line, min: 2}]), t([line, {...line, min: 4, max: 5}]), t(Array.from({length: 101}, (_, i) => ({min: i + 1, max: i + 1, text: "A"})))]) assert.throws(() => parseDmTable(bad), {name: /Error/}, JSON.stringify(bad)?.slice(0, 80));
	const full = parseDmTable({name: "x", lines: Array.from({length: DM_TABLE_LIMITS.lines}, (_, i) => ({min: i + 1, max: i + 1, text: "\u4e00".repeat(300)}))});
	assert.ok(Buffer.byteLength(JSON.stringify(full)) < DM_TABLE_LIMITS.bodyBytes, "a full table fits in a request");
	assert.equal(lineText(full.lines, 100), "\u4e00".repeat(300));
});
