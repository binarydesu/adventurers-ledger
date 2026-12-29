// The collector of the Decisions, and the one of the notes, through their own interface.
import {test} from "node:test";
import assert from "node:assert/strict";
import {DecisionList} from "../../shared/engine/collect/decision-list.js";
import {Notes} from "../../shared/engine/collect/notes.js";
import {rulesOf} from "../../shared/engine/collect/rules.js";

const listOf = (choices = {}, pools = {}) => {
	const notes = new Notes();
	return {notes, decisions: new DecisionList(rulesOf({choices, pools}, {}), notes)};
};
const options = ["a", "b", "c"].map(value => ({value, label: value}));

test("a Choice takes only valid Answers, each one once, up to its count", () => {
	const {decisions} = listOf({one: ["b", "b", "x", {}, "a", "c"], two: ["a"], three: "a"});
	const pick = (id, more = {}) => decisions.choose({id, type: "pick", count: 2, options, ...more});
	assert.deepEqual([pick("one"), pick("two"), pick("three"), pick("four")], [["b", "a"], ["a"], [], []]);
	assert.deepEqual(decisions.choices.map(c => c.missing), [false, true, true, true]);
	assert.deepEqual(pick("two", {given: ["a"]}), []);
	assert.deepEqual([pick("four", {optional: true}), decisions.choices.at(-1).missing], [[], false]);
	assert.deepEqual([decisions.answered("one").value, decisions.answered("four")?.optional, decisions.answered("none")], [["b", "a"], true, null]);
});

test("a fixed Answer counts before the stored one, and a fallback only without one", () => {
	const {decisions} = listOf({id: 1});
	const alt = more => decisions.choose({id: "id", type: "alt", options: [{value: 0}, {value: 1}, {value: 2}], ...more});
	assert.deepEqual([alt({}), alt({fallback: 2}), alt({fixed: 2}), alt({id: "new", fallback: 2}), alt({id: "new"})], [1, 1, 2, 2, null]);
	assert.ok(decisions.choices.every(c => !("fallback" in c)));
});

test("an Answer with an older name of an option counts as this option", () => {
	const {decisions} = listOf({id: ["old"]}, {pool: ["old", "b"]});
	const renamed = [{value: "new", was: ["old"]}, {value: "b"}];
	assert.deepEqual(decisions.choose({id: "id", type: "pick", options: renamed}), ["new"]);
	assert.deepEqual(decisions.addPool({id: "pool", options: renamed, limit: 2}), ["new", "b"]);
});

test("a Decision without options is a note and stays not open", () => {
	const {decisions, notes} = listOf();
	decisions.choose({id: "none", type: "entity", options: []});
	assert.deepEqual([decisions.choices[0].missing, notes.list], [false, [{key: "warn.noOptions", params: {id: "none"}}]]);
});

test("a Pool with too many values has a note, and a Pool with too few is open", () => {
	const {decisions, notes} = listOf({}, {full: ["a", "b", "x"], short: ["a"], own: "a"});
	const pool = (id, more) => decisions.addPool({id, options, limit: 1, ...more});
	assert.deepEqual([pool("full"), pool("short", {limit: 2}), pool("own"), pool("free", {optional: true})], [["a", "b"], ["a"], [], []]);
	assert.deepEqual(notes.list, [{key: "warn.poolOver", params: {pool: "full", limit: 1}}]);
	decisions.addOpen("species");
	assert.deepEqual(decisions.countOpen(), {pendingChoices: 1, pendingPools: 2, pending: 3});
	assert.deepEqual(decisions.pools.map(p => p.missing), [false, true, true, false]);
});

test("the same note about the data comes once, and one about spells has its own text", () => {
	const notes = new Notes();
	const checked = {name: "Gift", _check: [{code: "form", field: "resist", value: "x"}, {code: "ref", field: "additionalSpells"}, {code: "ref", field: "feats"}]};
	notes.addChecked(checked);
	notes.addChecked(checked);
	notes.addChecked(null);
	assert.deepEqual(notes.list.map(n => n.params), [
		{name: "Gift", code: "form", field: "resist", value: "x"}, {name: "Gift", code: "ref", field: "feats", value: ""},
	]);
});
