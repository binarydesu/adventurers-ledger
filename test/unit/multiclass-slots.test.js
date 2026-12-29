// Spell slots of a multiclass character: only classes that have slots at their level count for the multiclass table.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";

const {res} = await fixtureIndex();
const S = "TST";
/** The slots of a synthetic class by class level. The last row repeats up to level 20. */
const table = rows => [{rowsSpellProgression: Array.from({length: 20}, (_, i) => rows[Math.min(i, rows.length - 1)])}];
const HALF_2014 = table([[0], [2], [3], [3], [4, 2]]);
const HALF_2024 = table([[2], [2], [3], [3], [4, 2]]);
const THIRD = table([[0], [0], [2], [3]]);

const base = {source: S, hd: {number: 1, faces: 8}, proficiency: ["wis", "cha"], classFeatures: [], spellcastingAbility: "wis"};
const late = {...base, casterProgression: "1/2", preparedSpells: "<$level$> / 2 + <$wis_mod$>", classTableGroups: HALF_2014};
const idx = (() => {
	const data = JSON.parse(res.json);
	data.class.push(
		{...late, name: "Late A"}, {...late, name: "Late B"},
		{...base, name: "Bare", casterProgression: "full"},
		{...late, name: "Early A", classTableGroups: HALF_2024}, {...late, name: "Early B", classTableGroups: HALF_2024},
		{...late, name: "Trick", cantripProgression: Array(20).fill(2)},
		{...base, name: "Pact", casterProgression: "pact", classTableGroups: [{colLabels: ["Spell Slots", "Slot Level"], rows: Array(20).fill([1, "1st"])}]},
	);
	data.subclass.push({name: "Third", shortName: "Third", source: S, className: "Fighter", classSource: S, subclassFeatures: [], casterProgression: "1/3", spellcastingAbility: "int", subclassTableGroups: THIRD});
	return createIndex(data);
})();

/** The spellcasting of a character with the given levels, for example {"late a": 5, "late b": 1}. */
const casting = (classes, {ruleset = "2014", subclasses = {}} = {}) => {
	const levels = Object.entries(classes).flatMap(([name, n]) => Array.from({length: n}, () => ({class: `${name}|tst`, hp: null})));
	return evaluate({...newCharacter({ruleset}), levels, subclasses}, idx).sheet.spellcasting;
};
const slots = (...args) => casting(...args).slots;
const nine = (...row) => [...row, ...Array(9 - row.length).fill(0)];

test("2014: a half caster without slots at level 1 does not lower the slots of the other class", () => {
	assert.deepEqual(slots({"late a": 5}), nine(4, 2));
	assert.deepEqual(slots({"late a": 5, "late b": 1}), nine(4, 2));
	assert.deepEqual(slots({"late b": 1, "late a": 5}), nine(4, 2));
});

test("a caster class without a table of slots counts as before", () => {
	assert.deepEqual(slots({bare: 5}), nine(0));
	assert.deepEqual(slots({bare: 3, "late a": 2}), nine(4, 3));
	// With a second class, the multiclass table gives the slots that the data of this class does not have.
	assert.deepEqual(slots({bare: 5, "late a": 1}), nine(4, 3, 2));
});

test("2014: two half casters with slots use the multiclass table", () => {
	// Level 2 + level 1 of the table.
	assert.deepEqual(slots({"late a": 5, "late b": 2}), nine(4, 2));
	// The table gives more than the table of one class: 3 + 1.
	assert.deepEqual(slots({"late a": 6, "late b": 2}), nine(4, 3));
	assert.deepEqual(slots({"late a": 2, "late b": 2}), nine(3));
});

test("a subclass that casts uses its own table next to a class without slots", () => {
	const third = {subclasses: {"fighter|tst": "fighter|tst|third|tst"}};
	assert.deepEqual(slots({fighter: 4}, third), nine(3));
	assert.deepEqual(slots({fighter: 4, "late a": 1}, third), nine(3));
	// The other way round: the subclass has no slots before level 3 of its class.
	assert.deepEqual(slots({fighter: 2, "late a": 5}, third), nine(4, 2));
	// Both have slots: 1 + 2.
	assert.deepEqual(slots({fighter: 4, "late a": 4}, third), nine(4, 2));
});

test("no class has slots at its level: no slots, also with the 2024 rounding", () => {
	assert.deepEqual(slots({"late a": 1, "late b": 1}), nine(0));
	assert.deepEqual(slots({"late a": 1, "late b": 1}, {ruleset: "2024"}), nine(0));
});

test("2024: half casters have slots at level 1, so both count and round up", () => {
	assert.deepEqual(slots({"early a": 5, "early b": 1}, {ruleset: "2024"}), nine(4, 3));
	assert.deepEqual(slots({"early a": 1, "early b": 1}, {ruleset: "2024"}), nine(3));
	assert.deepEqual(slots({"early a": 1, wizard: 1}, {ruleset: "2024"}), nine(3));
});

test("a class with cantrips but no slots keeps its spellcasting, and does not count for the table", () => {
	const {classes, slots: got} = casting({"late a": 5, trick: 1});
	assert.deepEqual(got, nine(4, 2));
	const {className, cantrips, dc, attack, maxLevel, prepared} = classes.find(c => c.classKey === "trick|tst");
	assert.deepEqual({className, cantrips, dc, attack, maxLevel, prepared}, {className: "Trick", cantrips: 2, dc: 11, attack: 3, maxLevel: 0, prepared: 0});
});

test("pact slots stay apart from the slots of the other classes", () => {
	const got = casting({pact: 2, "late a": 5, "late b": 1});
	assert.deepEqual([got.slots, got.pact], [nine(4, 2), {count: 1, level: 1}]);
});
