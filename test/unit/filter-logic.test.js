import {test} from "node:test";
import assert from "node:assert/strict";
import {rowMatches, cycleValue, setGroup, setRange, setValues, quickGroups, activePills, rangeText, removePill, handlesOf, moveHandle, nearestHandle, choiceGroup, rangeGroup, MODES_IN, MODES_OUT} from "../../client/src/lib/filter-logic.js";

const row = values => ({values});
const st = (fid, pairs) => ({[fid]: Object.fromEntries(pairs)});

test("filter: no active filter shows every row", () => {
	assert.equal(rowMatches(row({a: "x"}), {}, {}, "and"), true);
	assert.equal(rowMatches(row({}), {a: {}}, {}, "and"), true);
});

test("filter: included values combine with OR by default", () => {
	const state = st("lvl", [["1", "in"], ["2", "in"]]);
	assert.equal(rowMatches(row({lvl: "1"}), state, {}, "and"), true);
	assert.equal(rowMatches(row({lvl: "3"}), state, {}, "and"), false);
	assert.equal(rowMatches(row({lvl: ["3", "2"]}), state, {}, "and"), true, "a row with several values matches on one");
	assert.equal(rowMatches(row({}), state, {}, "and"), false, "a row without the value does not match");
});

test("filter: the include mode AND needs every included value, XOR exactly one", () => {
	const state = st("tag", [["a", "in"], ["b", "in"]]);
	const and = {tag: {in: "and"}};
	const xor = {tag: {in: "xor"}};
	assert.equal(rowMatches(row({tag: ["a", "b"]}), state, and, "and"), true);
	assert.equal(rowMatches(row({tag: ["a"]}), state, and, "and"), false);
	assert.equal(rowMatches(row({tag: ["a", "b"]}), state, xor, "and"), false);
	assert.equal(rowMatches(row({tag: ["a"]}), state, xor, "and"), true);
	assert.equal(rowMatches(row({tag: ["c"]}), state, xor, "and"), false);
});

test("filter: excluded values hide a row with OR (any) or AND (all of them)", () => {
	const state = st("tag", [["a", "out"], ["b", "out"]]);
	assert.equal(rowMatches(row({tag: ["a"]}), state, {}, "and"), false);
	assert.equal(rowMatches(row({tag: ["c"]}), state, {}, "and"), true);
	const and = {tag: {out: "and"}};
	assert.equal(rowMatches(row({tag: ["a"]}), state, and, "and"), true, "only one of two excluded values is present");
	assert.equal(rowMatches(row({tag: ["a", "b"]}), state, and, "and"), false);
});

test("filter: include and exclude work together in one group", () => {
	const state = st("tag", [["a", "in"], ["b", "out"]]);
	assert.equal(rowMatches(row({tag: ["a"]}), state, {}, "and"), true);
	assert.equal(rowMatches(row({tag: ["a", "b"]}), state, {}, "and"), false);
	assert.equal(rowMatches(row({tag: ["c"]}), state, {}, "and"), false);
});

test("filter: groups combine with AND or OR", () => {
	const state = {...st("lvl", [["1", "in"]]), ...st("school", [["V", "in"]])};
	const r = (lvl, school) => row({lvl, school});
	assert.equal(rowMatches(r("1", "V"), state, {}, "and"), true);
	assert.equal(rowMatches(r("1", "E"), state, {}, "and"), false);
	assert.equal(rowMatches(r("1", "E"), state, {}, "or"), true);
	assert.equal(rowMatches(r("2", "E"), state, {}, "or"), false);
});

test("filter: a click cycles include, exclude, reset", () => {
	let s = {};
	s = cycleValue(s, "g", "x");
	assert.deepEqual(s, {g: {x: "in"}});
	s = cycleValue(s, "g", "x");
	assert.deepEqual(s, {g: {x: "out"}});
	s = cycleValue(s, "g", "x");
	assert.deepEqual(s, {g: {}});
	const before = {g: {x: "in"}};
	cycleValue(before, "g", "x");
	assert.deepEqual(before, {g: {x: "in"}}, "the old state does not change");
});

test("filter: All, None and Clear set the whole group", () => {
	const options = [{value: "a"}, {value: 2}, {value: "c"}];
	assert.deepEqual(setGroup({}, "g", options, "in"), {g: {a: "in", 2: "in", c: "in"}});
	assert.deepEqual(setGroup({}, "g", options, "out"), {g: {a: "out", 2: "out", c: "out"}});
	assert.deepEqual(setGroup({g: {a: "in"}, h: {z: "in"}}, "g", options, null), {g: {}, h: {z: "in"}});
	assert.deepEqual(setGroup({g: {z: "in"}}, "g", options.slice(0, 1), "in"), {g: {a: "in"}}, "values that are not options vanish");
});

test("filter: the summary lists the active values with their state", () => {
	const filters = [{id: "lvl", label: "Level", options: [{value: "1", label: "1"}, {value: "2", label: "2"}]}, {id: "school", label: "School", options: [{value: "V", label: "Evocation"}]}];
	const state = {lvl: {2: "out", 1: "in"}, school: {V: "in"}, ghost: {x: "in"}};
	const pills = activePills(filters, state);
	assert.deepEqual(pills.map(p => [p.group, p.label, p.state]), [["Level", "1", "in"], ["Level", "2", "out"], ["School", "Evocation", "in"]]);
	assert.deepEqual(activePills(filters, {}), []);
});

test("filter: a range shows the numbers between its sides, and each side can stay open", () => {
	const at = n => ({values: {ac: n}});
	const shown = range => [10, 12, 15, null].filter(n => rowMatches(at(n), {ac: range}, {}, "and"));
	assert.deepEqual(shown({from: 12}), [12, 15]);
	assert.deepEqual(shown({to: 12}), [10, 12]);
	assert.deepEqual(shown({from: 12, to: 12}), [12]);
	assert.deepEqual(shown({from: 15, to: 12}), [12, 15], "the sides can stand in the wrong order");
	assert.deepEqual(shown({}), [10, 12, 15, null], "an open range is no filter");
	const state = setRange(setRange({}, "ac", "from", 0), "ac", "to", 5);
	assert.deepEqual(state, {ac: {from: 0, to: 5}});
	assert.deepEqual(setRange(state, "ac", "from", null), {ac: {to: 5}});
	const defs = [{id: "ac", label: "AC", kind: "range", options: []}];
	const [pill] = activePills(defs, state);
	assert.deepEqual([pill.label, pill.state], ["0 – 5", "range"]);
	assert.deepEqual(activePills(defs, removePill(state, pill)), []);
	const crs = {options: [{value: 0.25, label: "1/4"}]};
	assert.deepEqual([rangeText({to: 0.25}, crs), rangeText({from: 0.25}, crs), rangeText({from: 0.25, to: 0.25}, crs)], ["≤ 1/4", "≥ 1/4", "1/4"]);
});

test("filter: the handles of a slider follow the range, and an end leaves the side open", () => {
	const steps = [0.01, 1, 5, 50, 1000];
	assert.deepEqual([handlesOf(steps, {}), handlesOf(steps, {from: 5}), handlesOf(steps, {to: 5}), handlesOf(steps, {from: 2, to: 60})], [[0, 4], [2, 4], [0, 2], [2, 3]]);
	assert.deepEqual([handlesOf(steps, {from: 2000}), handlesOf(steps, {to: 0})], [[4, 4], [0, 0]], "a typed number can lie outside the steps");
	let s = moveHandle({}, "cost", steps, "to", 3);
	assert.deepEqual(s, {cost: {to: 50}});
	s = moveHandle(s, "cost", steps, "from", 1);
	assert.deepEqual(s, {cost: {to: 50, from: 1}});
	assert.deepEqual(moveHandle(s, "cost", steps, "from", 4), {cost: {to: 50, from: 50}}, "a handle stops at the other one");
	assert.deepEqual(moveHandle(moveHandle(s, "cost", steps, "from", 0), "cost", steps, "to", 4), {cost: {}}, "both at their ends: no filter");
	assert.deepEqual([nearestHandle([1, 3], 1.4), nearestHandle([1, 3], 2.8), nearestHandle([2, 2], 1), nearestHandle([2, 2], 3), nearestHandle([2, 2], 2)], ["from", "to", "from", "to", null]);
});

test("filter: a group shows only when it can split the list", () => {
	const rows = [{values: {type: "b", n: 2, tag: ["x"]}}, {values: {type: "a", n: 10, tag: []}}, {values: {type: "a", n: null}}];
	assert.deepEqual(choiceGroup(rows, "type", "Type", {order: ["b"], names: new Map([["a", "A!"]]), folded: true}), [{id: "type", label: "Type", options: [{value: "b", label: "b"}, {value: "a", label: "A!"}], folded: true}]);
	assert.equal(choiceGroup(rows, "tag", "Tag").length, 1, "one value that not all rows have");
	assert.deepEqual([choiceGroup(rows.slice(1), "type", "Type"), choiceGroup(rows, "ghost", "Ghost")], [[], []]);
	assert.deepEqual(rangeGroup(rows, "n", "N")[0].steps, [2, 10]);
	assert.deepEqual(rangeGroup(rows.slice(0, 1), "n", "N"), []);
});

test("filter: a quick button sets exactly the sources of its group", () => {
	const options = ["PHB", "XGE", "AL", "UAFoo", "MyBrew", "Mystery"].map(value => ({value}));
	const groups = {PHB: "core", XGE: "supplement", AL: "adventure", UAFoo: "ua", MyBrew: "homebrew"};
	const quick = quickGroups(options, v => groups[v]);
	assert.deepEqual(quick.map(q => q.id), ["core", "adventures", "ua", "homebrew"]);
	assert.deepEqual(quick.find(q => q.id === "core").values, ["PHB", "XGE", "Mystery"], "an unknown source counts as other");
	assert.deepEqual(quickGroups([{value: "PHB"}], v => groups[v]).map(q => q.id), ["core"], "buttons without sources are left out");
	assert.deepEqual(setValues({g: {z: "out"}, h: {a: "in"}}, "g", ["PHB", 2], "in"), {g: {PHB: "in", 2: "in"}, h: {a: "in"}});
	assert.deepEqual(setValues({g: {z: "out"}}, "g", ["PHB"], "in", true), {g: {z: "out", PHB: "in"}}, "a click with Shift adds to the group");
});

test("filter: the mode lists start with OR", () => {
	assert.equal(MODES_IN[0], "or");
	assert.equal(MODES_OUT[0], "or");
	assert.deepEqual(MODES_IN, ["or", "and", "xor"]);
	assert.deepEqual(MODES_OUT, ["or", "and"]);
});
