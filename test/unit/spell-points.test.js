// The variant "spell points": the pool, what a cast spends, rests, a switch of the variant in both directions, and the exports.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {applyCast, castChoices, defaultChoice} from "../../shared/engine/casting.js";
import {canMakeSlot, makeSlot, pointCost, pointPool, returnSlot, setPoints, spentPoints} from "../../shared/engine/spell-points.js";
import {restChanges, restState, samePlayState} from "../../shared/engine/rest.js";
import {levelChanges} from "../../shared/engine/level-changes.js";
import {spellBoxes} from "../../shared/engine/spell-list.js";
import {applyFields, diffFields, isStateField} from "../../shared/character-fields.js";
import {ValidationError, newCharacter, newState, validateState} from "../../shared/character.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {importFoundryActor} from "../../shared/foundry/import.js";
import {FIELDS} from "../../shared/pdf/sheet-fields.js";
import {officialSheetValues} from "../../shared/pdf/sheet-template.js";
import {pointsText} from "../../shared/pdf/sheet-pdf.js";
import {t} from "../../client/src/i18n/index.js";

const {res} = await fixtureIndex();
const S = "TST";
const table = rows => [{rowsSpellProgression: Array.from({length: 20}, (_, i) => rows[Math.min(i, rows.length - 1)])}];
const base = {source: S, hd: {number: 1, faces: 8}, proficiency: ["wis", "cha"], classFeatures: [], spellcastingAbility: "wis"};
const idx = (() => {
	const data = JSON.parse(res.json);
	data.class.push(
		{...base, name: "High", casterProgression: "full", classTableGroups: table([[4, 3, 3, 3, 2, 1]])},
		{...base, name: "Half", casterProgression: "1/2", classTableGroups: table([[0], [2], [3], [3], [4, 2]])},
		{...base, name: "Pact", casterProgression: "pact", classTableGroups: [{colLabels: ["Spell Slots", "Slot Level"], rows: Array(20).fill([2, "1st"])}]},
	);
	return createIndex(data);
})();
const POINTS = {sourcePolicy: {mode: "all", list: [], variants: {spells: "points"}}};
const make = (classes, extra = {}) => ({...newCharacter({ruleset: "2014", name: "A"}), levels: Object.entries(classes).flatMap(([name, n]) => Array.from({length: n}, () => ({class: `${name}|tst`, hp: null}))), ...extra});
const sheetOf = (char, opts = POINTS) => evaluate(char, idx, opts).sheet;
const HIGH = sheetOf(make({high: 11}));
const {slots} = HIGH.spellcasting;
const row = {key: "bolt|tst", from: null, usage: []};
const choices = (level, state, sheet = HIGH) => castChoices({spell: {name: "Bolt", level}, row, sheet, state, ruleset: "2014"}).choices;
const cast = (level, state, id = null, sheet = HIGH) => {
	const list = choices(level, state, sheet);
	applyCast(state, id ? list.find(c => c.id === id) : defaultChoice(list), {key: row.key, concentration: false, slots: sheet.spellcasting.slots});
	return state;
};

test("the cost of each level, and the pool from the slots of the class", () => {
	assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(pointCost), [2, 3, 5, 6, 7, 9, 10, 11, 13]);
	assert.deepEqual(HIGH.spellcasting.points, {max: 73, level: 6});
	assert.deepEqual(pointPool([4, 3, 3, 3, 3, 2, 2, 1, 1]), {max: 133, level: 9});
	assert.equal(pointPool([0, 0]), null);
	assert.equal(sheetOf(make({half: 1})).spellcasting.points, undefined, "no slots yet");
	assert.deepEqual(sheetOf(make({half: 5})).spellcasting.points, {max: 14, level: 2});
	assert.deepEqual(sheetOf(make({half: 5, high: 1})).spellcasting.points, {max: 14, level: 2}, "the multiclass table counts");
});

test("without the variant nothing is there, and Pact Magic keeps its slots", () => {
	assert.equal("points" in sheetOf(make({high: 5}), {}).spellcasting, false);
	assert.equal("spellPoints" in newState(), false);
	assert.equal("spellPoints" in validateState(newState()), false);
	const warlock = sheetOf(make({pact: 2}));
	assert.equal(warlock.spellcasting.points, undefined);
	assert.deepEqual(choices(1, newState(), warlock).map(c => c.id), ["pact", "dice"]);
	const both = sheetOf(make({pact: 2, half: 2}));
	assert.deepEqual(choices(1, newState(), both).map(c => c.id), ["pact", "points:1", "dice"]);
});

test("a cast spends points, also at a higher level, and the slots stay as they are", () => {
	const state = newState();
	assert.deepEqual(choices(2, state).map(c => c.id), ["points:2", "points:3", "points:4", "points:5", "points:6", "dice"]);
	cast(2, state);
	cast(2, state, "points:4");
	assert.deepEqual(state.spellPoints, {used: 9, high: []});
	assert.deepEqual(state.slotsUsed, newState().slotsUsed);
	assert.deepEqual(choices(2, state)[0], {id: "points:2", kind: "points", level: 2, count: 3, left: 64, max: 73});
	assert.deepEqual(choices(7, state).map(c => c.id), ["dice"], "no slot above the highest one of the class");
});

test("a cast without enough points, or a second slot of level 6, is not possible", () => {
	const state = cast(6, newState());
	assert.deepEqual(state.spellPoints, {used: 9, high: [6]});
	assert.deepEqual(choices(6, state).map(c => c.id), ["dice"]);
	makeSlot(state, slots, 6);
	assert.equal(state.spellPoints.used, 9, "no change without a free slot");
	setPoints(state, slots, 70);
	assert.deepEqual(choices(1, state).map(c => c.id), ["points:1", "points:2", "dice"]);
	setPoints(state, slots, 999);
	assert.deepEqual([state.spellPoints.used, canMakeSlot(state, slots, 1)], [73, false]);
	setPoints(state, slots, -5);
	assert.deepEqual(state.spellPoints, {used: 0, high: [6]}, "points alone do not give back the slot of level 6");
});

test("a slot that a feature gives back becomes points of the same value", () => {
	const state = cast(6, cast(3, newState()));
	returnSlot(state, slots, 2);
	assert.deepEqual(state.spellPoints, {used: 11, high: [6]});
	returnSlot(state, slots, 6);
	assert.deepEqual(state.spellPoints, {used: 2, high: []});
	returnSlot(state, slots, 6);
	assert.equal(state.spellPoints.used, 2);
	returnSlot(state, slots, 5);
	assert.equal(state.spellPoints.used, 0, "never more than the pool");
});

test("a switch of the variant: it starts with the spent slots, and the slots come back as they were", () => {
	const used = [2, 1, 0, 0, 0, 1, 0, 0, 0];
	const state = {...newState(), slotsUsed: [...used]};
	assert.deepEqual(spentPoints(state, slots), {used: 16, high: [6], left: 57});
	cast(1, state);
	assert.equal(state.spellPoints.used, 18);
	const off = sheetOf(make({high: 11}), {});
	assert.equal(choices(1, state, off)[0].left, 2);
	assert.deepEqual(state.slotsUsed, used);
	// More slots than there are, from a higher level or from untrusted data.
	assert.deepEqual(spentPoints({slotsUsed: [20]}, slots), {used: 8, high: [], left: 65});
	assert.equal(spentPoints({spellPoints: {used: 500, high: []}}, slots).left, 0);
});

test("a long rest gives everything back, a short rest only pact slots", () => {
	const char = make({high: 11}, {state: cast(6, {...newState(), slotsUsed: [1, 0, 0, 0, 0, 0, 0, 0, 0]})});
	const short = restState(char, HIGH, "short");
	assert.deepEqual(short.spellPoints, {used: 11, high: [6]});
	const long = restState(char, HIGH, "long");
	assert.equal("spellPoints" in long, false);
	assert.deepEqual(long.slotsUsed, newState().slotsUsed);
	assert.deepEqual(restChanges(char.state, long, HIGH).filter(c => /pell|lot/.test(c.kind)), [{kind: "spellPoints", from: 62, to: 73}, {kind: "highSlot", level: 6}]);
	assert.equal(samePlayState(char.state, long), false);
});

test("the server takes the play state field by field, and it refuses bad numbers", () => {
	const before = make({high: 11});
	const after = {...before, state: cast(6, structuredClone(before.state))};
	const changes = diffFields(before, after);
	assert.deepEqual(changes, [{field: "state.spellPoints", old: null, value: {used: 9, high: [6]}}]);
	assert.ok(changes.every(c => isStateField(c.field)));
	assert.deepEqual(applyFields(before, changes).state.spellPoints, {used: 9, high: [6]});
	assert.equal(applyFields(after, diffFields(after, before)).state.spellPoints, undefined);
	assert.deepEqual(validateState({spellPoints: {used: 3, high: [6, 6, 7], x: 1}}).spellPoints, {used: 3, high: [6, 7]});
	assert.equal("spellPoints" in validateState({spellPoints: "x"}), false);
	for (const bad of [{used: -1}, {used: "3"}, {used: 1e6}, {used: 1, high: [5]}, {used: 1, high: ["toString"]}]) assert.throws(() => validateState({spellPoints: bad}), ValidationError);
});

test("a new level names the points, and a granted spell says that points pay for it", () => {
	const at = n => evaluate(make({half: n}), idx, POINTS);
	assert.deepEqual(levelChanges(at(4), at(5)).filter(c => /pell|lot/.test(c.kind)), [{kind: "spellPoints", from: 6, to: 14}, {kind: "spellPointsLevel", from: 1, to: 2}]);
	const result = at(5);
	const key = [...idx.spells.keys()][0];
	result.sheet.spellcasting.other.push({key, name: "x", kind: "innate", uses: {per: "long", count: 1}, slots: true, origin: {type: "feat", name: "Gift"}, ability: "wis"});
	const rows = spellBoxes(result, idx).boxes[0].groups.flatMap(g => g.rows).filter(r => r.from?.name === "Gift");
	assert.deepEqual(rows[0].usage.map(u => u.id), ["per", "spellPoints"]);
});

test("Foundry: the pool is a feature with uses, and it comes back with the slots", () => {
	const state = cast(6, {...newState(), slotsUsed: [1, 0, 0, 0, 0, 0, 0, 0, 0]});
	const char = make({high: 11}, {state});
	const pool = actor => actor.items.find(i => i.name === "Spell Points");
	const actor = JSON.parse(JSON.stringify(exportFoundryActor(char, evaluate(char, idx, POINTS), idx)));
	assert.deepEqual(pool(actor).system.uses, {max: "73", spent: 11, recovery: [{period: "lr", type: "recoverAll"}]});
	pool(actor).flags["adventurers-ledger"].spellPoints.push("x", 99);
	const back = importFoundryActor(actor, idx);
	assert.deepEqual([back.char.state.spellPoints, back.char.state.slotsUsed], [state.spellPoints, state.slotsUsed]);
	assert.deepEqual(back.report.unmatched, []);
	assert.equal(pool(exportFoundryActor(char, evaluate(char, idx), idx)), undefined, "standard rules: no pool");
});

test("the official sheet has the pool above the class features, and no spell slots", () => {
	const char = make({high: 11}, {state: {...newState(), slotsUsed: [1, 0, 0, 0, 0, 0, 0, 0, 0]}});
	assert.match(pointsText(t, HIGH.spellcasting.points), /^73 .*1st 2, 2nd 3, 3rd 5, 4th 6, 5th 7, 6th 9 \(once\)$/);
	const values = opts => officialSheetValues({char, result: evaluate(char, idx, opts), idx, t, form: null}).values;
	const [points, standard] = [values(POINTS), values({})];
	assert.match(points[FIELDS.classFeatures[0]].text, /^Spell points: 73 /);
	assert.deepEqual([points[FIELDS.slotTotal[0]].text, points[FIELDS.slotUsed[0][0]]], ["", false]);
	assert.deepEqual([standard[FIELDS.slotTotal[0]].text, standard[FIELDS.slotUsed[0][0]]], ["4", true]);
});
