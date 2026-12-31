// Homebrew writes the spells of a subclass in many ways. Each way gives a character the same spells at the same level.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {spellsAboveSlots} from "../helpers/spell-slots.mjs";
import {newCharacter} from "../../shared/character.js";
import {evaluate} from "../../shared/engine/evaluate.js";

let idx;
const PRIEST = "priest|tst";
const LEVELS = Array.from({length: 20}, (_, i) => i + 1);
const names = level => [1, 2].map(n => `test ${level}-${n}|tst`);
const all = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** The slots of each kind of caster: the highest level of a slot at a class level. */
const full = level => Math.min(9, Math.ceil(level / 2));
const half = level => (level < 2 ? 0 : Math.min(5, Math.ceil(level / 4)));
const pact = level => Math.min(5, Math.ceil(level / 2));
const table = top => ({classTableGroups: [{rowsSpellProgression: LEVELS.map(l => all.slice(1).map(n => (n <= top(l) ? 2 : 0)))}]});
const CASTERS = {
	full: {top: full, cls: {casterProgression: "full", ...table(full)}},
	half: {top: half, cls: {casterProgression: "1/2", ...table(half)}},
	pact: {top: pact, cls: {casterProgression: "pact", classTableGroups: [{colLabels: ["Spell Slots", "Slot Level"], rows: LEVELS.map(l => [2, `${pact(l)}th`])}]}},
};

/** The ways to write "two cantrips and two spells of each level", as the data of `known` or `prepared`. */
const byLevel = make => Object.fromEntries(all.map(n => [`s${n}`, make(n)]));
const NOTATIONS = {
	"by spell level": () => byLevel(names),
	"by spell level, one level deeper": () => byLevel(n => ({_: names(n)})),
	"by class level": top => LEVELS.reduce((out, l) => {
		const fresh = all.filter(n => n <= top(l) && (l === 1 || n > top(l - 1)));
		return fresh.length ? {...out, [l]: fresh.flatMap(names)} : out;
	}, {}),
	"without a level": () => ({_: all.flatMap(names)}),
	"without a level, by a filter": () => ({_: [{all: "source=TST;TSN|school=X"}]}),
};

before(async () => {
	const fixture = await fixtureIndex();
	const spells = new Map(fixture.idx.spells);
	const model = spells.get("bolt|tst");
	for (const level of all) for (const key of names(level)) spells.set(key, {...model, name: key.split("|")[0], level, school: "X"});
	idx = {...fixture.idx, spells};
});

function sheetOf (list, level, cls, {ruleset = "2024", subclass = {}} = {}) {
	const classes = new Map(idx.classes).set(PRIEST, {...idx.classes.get(PRIEST), ...cls});
	const dawn = `${PRIEST}|dawn|tst`;
	const subclasses = new Map(idx.subclasses).set(dawn, {...idx.subclasses.get(dawn), additionalSpells: list ? [list] : undefined, ...subclass});
	const own = {...idx, classes, subclasses};
	return evaluate({...newCharacter({ruleset, name: "A"}), species: {key: "testling|tst"}, levels: Array(level).fill({class: PRIEST, hp: null}), subclasses: {[PRIEST]: dawn}}, own);
}

for (const [caster, {top, cls}] of Object.entries(CASTERS)) {
	for (const kind of ["prepared", "known"]) {
		for (const [name, list] of Object.entries(NOTATIONS)) {
			test(`${caster} caster, ${kind} spells ${name}: the spells come with the slots, at every level`, () => {
				// The subclass starts at level 3.
				for (const level of LEVELS.slice(2)) {
					const result = sheetOf({[kind]: list(top)}, level, cls);
					const block = result.sheet.spellcasting.classes[0];
					assert.equal(block.maxLevel, top(level), `slots at level ${level}`);
					assert.deepEqual(spellsAboveSlots(result, idx), [], `level ${level}`);
					const got = kind === "prepared" ? block.alwaysPrepared : block.bonusKnown;
					assert.deepEqual([...got].sort(), all.filter(n => n <= top(level)).flatMap(names).sort(), `level ${level}`);
				}
			});
		}
	}
}

test("a free use needs no slots, so its level does not count", () => {
	const {sheet} = sheetOf({innate: {_: {daily: {1: names(5)}}}}, 3, CASTERS.full.cls);
	assert.deepEqual(sheet.spellcasting.other.map(s => s.key).sort(), names(5));
});

test("a choice without a class level offers only spells that the slots reach", () => {
	const {choices} = sheetOf({known: {_: [{choose: "school=X"}]}}, 3, CASTERS.full.cls);
	const offered = choices.find(c => c.id.includes(":spells:known:")).options.map(o => o.value);
	assert.deepEqual(offered.sort(), [0, 1, 2].flatMap(names).sort());
});

// Homebrew also writes the slots in other tables than the official books.
const cellsOf = (top, count) => l => all.slice(1, count + 1).map(n => (n <= top(l) ? 2 : 0));
const ORDINALS = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th"];
const TABLES = {
	"plain columns": {colLabels: ORDINALS, rows: LEVELS.map(cellsOf(full, 9))},
	"plain columns between others, with tags, text and dashes": {
		colLabels: ["Cantrips Known", ...ORDINALS.map((label, i) => `{@filter ${label}|spells|level=${i + 1}}`), "Tricks"],
		rows: LEVELS.map(l => [3, ...cellsOf(full, 9)(l).map(n => (n ? String(n) : "\u2014")), 1]),
	},
	"cells with extra slots after a plus": {colLabels: ORDINALS, rows: LEVELS.map(l => cellsOf(full, 9)(l).map(n => (n ? "1+1" : "-")))},
	"a label that is there twice by mistake": {colLabels: ["1st", "2nd", ...ORDINALS.slice(1)], rows: LEVELS.map(cellsOf(full, 9))},
};

for (const ruleset of ["2014", "2024"]) {
	for (const [name, group] of Object.entries(TABLES)) {
		test(`${ruleset}: a class has the slots of ${name}`, () => {
			for (const level of [1, 5, 20]) {
				const {spellcasting} = sheetOf(null, level, {casterProgression: "full", classTableGroups: [group]}, {ruleset}).sheet;
				assert.equal(spellcasting.classes[0].maxLevel, full(level), `level ${level}`);
				assert.deepEqual(spellcasting.slots, cellsOf(full, 9)(level), `level ${level}`);
			}
		});
	}

	test(`${ruleset}: a subclass has the pact slots of its own table`, () => {
		const rows = LEVELS.map(l => (l < 3 ? [0, "-"] : [l < 11 ? 1 : 2, ORDINALS[pact(l) - 1]]));
		const subclass = {casterProgression: "pact", spellcastingAbility: "int", subclassTableGroups: [{colLabels: ["Spell Slots", "Spell Slot Level"], rows}]};
		const {spellcasting} = sheetOf(null, 5, {casterProgression: undefined, spellcastingAbility: undefined, classTableGroups: []}, {ruleset, subclass}).sheet;
		assert.deepEqual({count: spellcasting.pact.count, level: spellcasting.pact.level}, {count: 1, level: 3});
		assert.equal(spellcasting.classes[0].maxLevel, 3);
	});

	test(`${ruleset}: a class without slots has spells up to the level in its table, and no slots`, () => {
		const group = {colLabels: ["Points", "Maximum Spell\u00a0Level"], rows: LEVELS.map(l => [l, ORDINALS[full(l) - 1]])};
		const {spellcasting} = sheetOf(null, 5, {casterProgression: "full", classTableGroups: [group]}, {ruleset}).sheet;
		assert.equal(spellcasting.classes[0].maxLevel, 3);
		assert.ok(spellcasting.slots.every(n => !n) && !spellcasting.pact);
	});

	for (const [name, keyOf] of [["the levels of the spells", n => n], ["the levels of a full caster", n => 2 * n - 1]]) {
		test(`${ruleset}: a half caster with a list that has ${name} as its keys gets each spell with the slots`, () => {
			const prepared = Object.fromEntries([1, 2, 3, 4, 5].map(n => [keyOf(n), names(n)]));
			for (const level of LEVELS.slice(2)) {
				const block = sheetOf({prepared}, level, CASTERS.half.cls, {ruleset}).sheet.spellcasting.classes[0];
				assert.deepEqual([...block.alwaysPrepared].sort(), [1, 2, 3, 4, 5].filter(n => n <= half(level)).flatMap(names).sort(), `level ${level}`);
			}
		});
	}

	test(`${ruleset}: a list with class levels gives a single spell above the slots, as its author wrote it`, () => {
		const prepared = {3: names(1), 5: [...names(2), "test 3-1|tst"], 9: names(3), 13: names(4), 17: names(5)};
		const block = sheetOf({prepared}, 5, CASTERS.half.cls, {ruleset}).sheet.spellcasting.classes[0];
		assert.deepEqual([...block.alwaysPrepared].sort(), [...names(1), ...names(2), "test 3-1|tst"].sort());
	});
}
