// The start level of the guided builder: one class, any level from 1 to 20, in one step.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {pick, setLevel, open} from "../../shared/engine/decisions.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const fighter1 = () => pick(newCharacter({ruleset: "2024", name: "Start"}), idx, "class", "fighter|tst").char;
const ids = result => open(result).map(d => d.id);

test("setLevel: a higher start level adds all levels of the class and opens their decisions", () => {
	const start = fighter1();
	assert.ok(!ids(evaluate(start, idx)).some(id => id === "L4:asi"));
	const {char, result} = setLevel(start, idx, 5);
	assert.deepEqual(char.levels, Array.from({length: 5}, () => ({class: "fighter|tst", hp: null})));
	assert.equal(result.sheet.totalLevel, 5);
	assert.ok(ids(result).includes("L4:asi"), "the level 4 decision is open");
	assert.ok(ids(result).some(id => id.startsWith("subclass:")), "the subclass is open");
	assert.equal(start.levels.length, 1, "the given character stays as it was");
	validateCharacter(char);
});

test("setLevel: lower and higher again keeps the answers, and a lower level ignores them", () => {
	const five = setLevel(fighter1(), idx, 5).char;
	five.subclasses = {"fighter|tst": "fighter|tst|champion|tst"};
	five.choices = {...five.choices, "L4:asi": "ability score improvement|tst", "feat:L4:asi:ability:alt": 0, "feat:L4:asi:ability": {str: 2}};
	five.levels[2] = {class: "fighter|tst", hp: 7};
	const strength = evaluate(five, idx).sheet.scores.str;

	const low = setLevel(five, idx, 1);
	assert.equal(low.result.sheet.totalLevel, 1);
	assert.equal(low.result.sheet.scores.str, strength - 2, "the level 4 increase does not count at level 1");
	assert.equal(low.result.sheet.classes[0].subclass, null, "no subclass at level 1");
	assert.ok(!ids(low.result).some(id => id === "L4:asi" || id.startsWith("subclass:")));
	validateCharacter(low.char);

	const again = setLevel(low.char, idx, 5);
	assert.equal(again.result.sheet.scores.str, strength);
	assert.equal(again.result.sheet.classes[0].subclass?.name, "Champion");
	assert.ok(!ids(again.result).includes("L4:asi"));
	assert.equal(again.char.levels[2].hp, null, "a removed level loses its hit point roll");
});

test("setLevel: the same level keeps the rolls, and the limits hold", () => {
	const three = setLevel(fighter1(), idx, 3).char;
	three.levels[1] = {class: "fighter|tst", hp: 8};
	assert.equal(setLevel(three, idx, 3).char.levels[1].hp, 8);
	assert.equal(setLevel(three, idx, 4).char.levels[1].hp, 8);
	assert.equal(setLevel(three, idx, 20).result.sheet.totalLevel, 20);
	for (const bad of [0, 21, 2.5, "3", NaN]) assert.throws(() => setLevel(three, idx, bad), RangeError, String(bad));
	assert.throws(() => setLevel(newCharacter({ruleset: "2024"}), idx, 3), RangeError, "no class yet");
	const multi = {...three, levels: [...three.levels, {class: "wizard|tst", hp: null}]};
	assert.throws(() => setLevel(multi, idx, 6), RangeError, "more than one class: use Level up");
});
