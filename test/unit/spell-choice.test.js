// Spell choices of "additionalSpells": a fixed list of names offers exactly these spells, never the whole data.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers.mjs";
import {Evaluation} from "../../shared/engine/evaluate.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const CHOICE = "gift:spells:known:_:0";

function run (spec, {choices = {}, ruleset = "2024"} = {}) {
	const e = new Evaluation(validateCharacter({...newCharacter({ruleset, name: "List"}), choices}), idx);
	e.applyAdditionalSpells([{known: {_: [spec]}}], "gift", {type: "feat", name: "Gift"}, {});
	return {choice: e.choices.find(c => c.id === CHOICE), grants: e.spellGrants.map(g => [g.key, g.kind])};
}

test("a fixed list offers its spells only, with or without a source, a cantrip mark and any case", () => {
	const {choice, grants} = run({choose: {from: ["quick word", "Kind Word|TST#c", "mend wounds|tst#c", "no such spell", "quick word|tst"], count: 2}});
	assert.deepEqual(choice.options.map(o => [o.label, o.value]), [["Kind Word", "kind word|tst"], ["Mend Wounds", "mend wounds|tst"], ["Quick Word", "quick word|tst"]]);
	assert.deepEqual([choice.count, choice.missing, grants], [2, true, []]);
});

test("a stored spell from outside the list counts no longer, and the decision is open again", () => {
	const spec = {choose: {from: ["kind word", "quick word"], count: 1}};
	const wrong = run(spec, {choices: {[CHOICE]: ["grow test|tst"]}});
	assert.deepEqual([wrong.grants, wrong.choice.missing], [[], true]);
	const right = run(spec, {choices: {[CHOICE]: ["quick word|tst"]}});
	assert.deepEqual([right.grants, right.choice.missing], [[["quick word|tst", "known"]], false]);
});

test("a name without a source means the core book of the ruleset first", () => {
	for (const source of ["XPHB", "PHB"]) idx.spells.set(`twin test|${source.toLowerCase()}`, {name: "Twin Test", source, level: 0, entries: ["Test."]});
	const keys = ruleset => run({choose: {from: ["twin test"], count: 1}}, {ruleset}).choice.options.map(o => o.value);
	assert.deepEqual([keys("2024"), keys("2014")], [["twin test|xphb"], ["twin test|phb"]]);
});

test("a choice in a form that the app does not know offers nothing, instead of every spell", () => {
	for (const spec of [{choose: {}}, {choose: {from: "kind word"}}, {choose: 3}, {choose: ["kind word"]}]) {
		const {choice, grants} = run(spec);
		assert.deepEqual([choice, grants], [undefined, []], JSON.stringify(spec));
	}
	// A filter as text still works, and an empty one means every spell.
	assert.ok(run({choose: "level=0"}).choice.options.length > 0);
});
