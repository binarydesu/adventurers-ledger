// Roll tables: which tables of the data the app can roll on, and which line belongs to a result.
import test from "node:test";
import assert from "node:assert/strict";
import {ROLL_TEXT_MAX, cutText, lineAt, lineText, readRollTable} from "../../shared/roll-table.js";

const table = (die, cells, more = {}) => ({type: "table", colLabels: [die, "Result"], rows: cells.map((c, i) => [c, `Line ${i + 1}`]), ...more});
const ranges = t => readRollTable(t)?.lines.map(l => l && [l.min, l.max]) ?? null;

test("a single number, a range and a cell with a roll", () => {
	assert.deepEqual(ranges(table("d6", ["1-3", "4", "5–6"])), [[1, 3], [4, 4], [5, 6]]);
	assert.deepEqual(ranges(table("d4", [1, 2, 3, 4])), [[1, 1], [2, 2], [3, 3], [4, 4]]);
	const cell = roll => ({type: "cell", roll});
	assert.deepEqual(ranges(table("{@dice 1d8}", [cell({exact: 1}), cell({min: 2, max: 8})])), [[1, 1], [2, 8]]);
	assert.deepEqual(ranges(table("d6", ["{@b 1–2}", "3+"])), [[1, 2], [3, 6]]);
});

test("00 is 100, alone and at the end of a range", () => {
	assert.deepEqual(ranges(table("d100", ["01-05", "06–99", "00"])), [[1, 5], [6, 99], [100, 100]]);
	assert.deepEqual(ranges(table("d100", ["01-50", "51-00"])), [[1, 50], [51, 100]]);
	assert.deepEqual(ranges(table("d100", [{type: "cell", roll: {min: 1, max: 99, pad: true}}, {type: "cell", roll: {exact: 0, pad: true}}])), [[1, 99], [100, 100]]);
	assert.equal(ranges(table("d6", ["1-5", "00"])), null);
});

test("the die: a plain one, a tag with a name, more than one die, and a number beside it", () => {
	const die = (label, cells) => {
		const t = readRollTable(table(label, cells));
		return t && [t.expression, t.die];
	};
	assert.deepEqual(die("1d2", ["1", "2"]), ["1d2", "1d2"]);
	assert.deepEqual(die("D2", ["1", "2"]), ["d2", "D2"]);
	assert.deepEqual(die("{@dice 1d2|Card}", ["1", "2"]), ["1d2", "Card"]);
	assert.deepEqual(die("2d2", ["2", "3-4"]), ["2d2", "2d2"]);
	assert.deepEqual(die("{@dice d2 + d2}", ["2", "3-4"]), ["d2+d2", "d2 + d2"]);
	assert.deepEqual(die("1d2 + 1", ["2", "3"]), ["1d2+1", "1d2 + 1"]);
	for (const label of ["Level", "", null, 6, "d6 or d8", "d20 Roll Needed", "{@dice d4;d6}", "{@dice d6 + #$prompt_number$#}", "d100 + Level", "d1", "d9999", `d6${" + 1".repeat(60)}`]) assert.equal(die(label, ["1", "2"]), null, String(label));
});

test("each result needs exactly one line. A line with a dash has no number", () => {
	assert.deepEqual(ranges(table("d4", ["—", "1-2", "3-4"])), [null, [1, 2], [3, 4]]);
	for (const cells of [["1-2", "4"], ["1-3", "3-4"], ["1-3"], ["2-4"], ["1-4", "5"], ["4-1"], ["1-2", "", "3-4"], ["1-2", null, "3-4"], ["1-2", "three", "4"], ["1-4", "x"], ["—"], []]) assert.equal(ranges(table("d4", cells)), null, JSON.stringify(cells));
	for (const broken of [null, {}, {colLabels: ["d4"]}, {colLabels: "d4", rows: [["1-4"]]}, {colLabels: ["d4"], rows: "1-4"}, {colLabels: ["d4"], rows: [null]}, {colLabels: ["d4"], rows: [{row: 3}]}]) assert.equal(readRollTable(broken), null);
	assert.equal(readRollTable(table("d1000", Array.from({length: 1000}, (_, i) => i + 1))), null, "too many lines");
});

test("the text of a line has all other cells, without tags, and a limit", () => {
	const row = (...cells) => readRollTable({colLabels: ["d2"], rows: [["1", ...cells], ["2"]]}).lines[0].text;
	assert.equal(row("A {@item rope|TST}", 5, "", null), "A rope · 5");
	assert.equal(row({type: "entries", name: "Rain.", entries: ["It rains.", {type: "list", items: ["wet", "cold"]}]}), "Rain: It rains. wet cold");
	const long = row("word ".repeat(200));
	assert.ok(long.length <= ROLL_TEXT_MAX && long.endsWith("word…"), long.slice(-10));
	assert.equal(cutText("x".repeat(400)).length, ROLL_TEXT_MAX);
	assert.equal(cutText("a\u0000b\n\tc\u202ed", 80), "a b c d");
	assert.equal(readRollTable({colLabels: ["d2"], rows: [["1", "a"], ["2"]]}).lines[1].text, "");
});

test("the line of a result, also from lines that somebody else sends", () => {
	const {lines} = readRollTable(table("d4", ["—", "1-2", "3-4"]));
	assert.deepEqual([lineAt(lines, 1), lineAt(lines, 4), lineAt(lines, 5)], [1, 2, -1]);
	assert.equal(lineText(lines, 3), "Line 3");
	assert.equal(lineText([{min: 1, max: 4, text: "y".repeat(5000)}], 2).length, ROLL_TEXT_MAX);
	for (const broken of [undefined, null, "text", 3, {}, [null, 3, "x"], [{min: 1, max: 4}], [{min: 1, max: 4, text: {a: 1}}], [{min: 1, max: 4, text: " "}], [{min: 5, max: 9, text: "no"}]]) assert.equal(lineText(broken, 2), null, JSON.stringify(broken));
});
