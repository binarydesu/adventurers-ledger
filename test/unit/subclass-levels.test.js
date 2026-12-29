// Subclass features at levels where the class has no place for them. Homebrew has them, the official data does not.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {openByAge} from "../../shared/engine/decisions.js";
import {atLevel} from "../../shared/engine/plan.js";
import en from "../../client/src/i18n/en.js";
import {newCharacter} from "../../shared/character.js";

const KEY = "fighter|tst|odd|tst";
const ref = (name, level) => `${name}|Fighter|TST|Odd|TST|${level}`;

/** The fixtures with the subclass "Odd" of the fighter, who chooses it at level 3 and has a second place at level 6. */
async function oddIndex (features, more = {}) {
	const data = JSON.parse((await fixtureIndex()).res.json);
	data.class.find(c => c.name === "Fighter").classFeatures.push({classFeature: "Subclass Feature|Fighter|TST|6", gainSubclassFeature: true});
	const base = {source: "TST", className: "Fighter", classSource: "TST"};
	data.classFeature.push({...base, name: "Subclass Feature", level: 6, entries: []});
	data.subclass.push({...base, name: "Odd", shortName: "Odd", subclassFeatures: features.map(f => ref(f.name, f.level)), ...more});
	data.subclassFeature.push(...features.map(f => ({...base, subclassShortName: "Odd", subclassSource: "TST", entries: ["Text."], ...f})));
	return createIndex(data);
}

const fighter = (level, more = {}) => ({...newCharacter({ruleset: "2024", name: "A"}), levels: Array.from({length: level}, () => ({class: "fighter|tst", hp: null})), subclasses: {"fighter|tst": KEY}, ...more});
const gained = res => res.features.filter(f => f.origin.type === "subclass").map(f => [f.name, f.origin.level, f.origin.charLevel]);
const early = res => res.warnings.filter(w => w.params.code === "early").map(w => w.params);

test("the character gets a subclass feature at a level where the class has no place for it", async () => {
	const idx = await oddIndex([{name: "Start", level: 3}, {name: "Between", level: 5, skillProficiencies: [{any: 1}]}, {name: "Later", level: 6}]);
	assert.deepEqual(gained(evaluate(fighter(4), idx)), [["Start", 3, 3]]);
	const res = evaluate(fighter(6), idx);
	assert.deepEqual(gained(res), [["Start", 3, 3], ["Between", 5, 5], ["Later", 6, 6]]);
	assert.ok(res.choices.some(c => c.id === "L5:gain:between:skill:0" && c.missing), "its Decision belongs to the level");
	assert.deepEqual(res.warnings, evaluate(fighter(4), idx).warnings, "no new warning");
});

test("a subclass feature from before the choice of the subclass is not given, and the sheet names it", async () => {
	const idx = await oddIndex([{name: "Too Soon", level: 1}, {name: "Second", level: 2, resist: ["fire"]}, {name: "Start", level: 3}]);
	assert.deepEqual(evaluate(fighter(2), idx).warnings.map(w => w.key), [], "the character has no subclass yet");
	for (const level of [3, 6]) {
		const res = evaluate(fighter(level), idx);
		assert.deepEqual(gained(res), [["Start", 3, 3]]);
		assert.ok(!res.sheet.resist.includes("fire"));
		assert.deepEqual(res.warnings.filter(w => w.key === "warn.data").map(w => w.params), [
			{name: "Too Soon", code: "early", field: "subclassFeatures", value: 1},
			{name: "Second", code: "early", field: "subclassFeatures", value: 2},
		]);
	}
	assert.deepEqual(early(evaluate(fighter(6, {subclasses: {}}), idx)), [], "no subclass, no warning");
	assert.ok(en["finding.early"] && en["finding.early.value"].includes("{value}"));
});

test("a feature that another one of the subclass gives comes once and has no warning", async () => {
	const start = {name: "Start", level: 3, entries: [1, 5].map(level => ({type: "refSubclassFeature", subclassFeature: ref(level === 1 ? "Soon" : "Between", level)}))};
	const idx = await oddIndex([{name: "Soon", level: 1}, start, {name: "Between", level: 5}]);
	const res = evaluate(fighter(6), idx);
	assert.deepEqual(gained(res), [["Start", 3, 3], ["Soon", 3, 3], ["Between", 3, 3]]);
	assert.deepEqual(early(res), []);
});

test("a subclass with features only at the levels of the class works as before", async () => {
	const idx = await oddIndex([{name: "Start", level: 3}, {name: "Later", level: 6}, {name: "Start Two", level: 3}]);
	const res = evaluate(fighter(6), idx);
	assert.deepEqual(gained(res), [["Start", 3, 3], ["Start Two", 3, 3], ["Later", 6, 6]]);
	assert.deepEqual([early(res), res.choices.filter(c => c.kind === "subclass").length], [[], 1]);
});

test("each class of a multiclass character counts its own level", async () => {
	const idx = await oddIndex([{name: "Start", level: 3}, {name: "Between", level: 5}]);
	const char = fighter(5);
	char.levels.splice(2, 0, {class: "wizard|tst", hp: null}, {class: "wizard|tst", hp: null});
	assert.deepEqual(gained(evaluate(char, idx)), [["Start", 3, 5], ["Between", 5, 7]]);
});

test("a level-up and the plan show a feature between the places of the class", async () => {
	const idx = await oddIndex([{name: "Start", level: 3}, {name: "Between", level: 5, skillProficiencies: [{any: 1}]}], {featProgression: [{name: "Extra", category: ["FS"], progression: {5: 1}}]});
	const [before, after] = [evaluate(fighter(4), idx), evaluate(fighter(5), idx)];
	assert.deepEqual(after.features.filter(f => f.origin.charLevel === 5 && f.origin.type === "subclass").map(f => f.name), ["Between"]);
	const brought = openByAge(before, after).fresh;
	assert.ok(brought.includes("L5:gain:between:skill:0") && brought.includes("L5:sub:fp:extra:0"), brought.join());
	const char = {...fighter(4), plan: {levels: fighter(5).levels, choices: {"L5:gain:between:skill:0": ["arcana"]}, subclasses: {}, pools: {}}};
	assert.equal(atLevel(char, idx, 5, before).result.sheet.skills.arcana.prof, 1);
});

test("wrong references of homebrew do not stop the character", async () => {
	const idx = await oddIndex([{name: "Start", level: 3}]);
	idx.subclasses.get(KEY).subclassFeatures.push(null, 7, "", {}, ref("Nothing", 1), ref("Nothing", 5), ref("Nothing", "x"));
	const res = evaluate(fighter(6), idx);
	assert.deepEqual(gained(res), [["Start", 3, 3]]);
	assert.deepEqual(res.warnings.filter(w => /Nothing/i.test(JSON.stringify(w))).map(w => w.key), ["warn.missingFeature"]);
});
