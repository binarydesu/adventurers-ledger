// The classes of a character and their levels, as the builder step "Class" changes them.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {addClass, removeClass, setClassLevel} from "../../shared/engine/class-list.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {levelProblem} from "../../shared/leveling.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";

const [F, W, B, M] = ["fighter|tst", "wizard|tst", "barbarian|ts1", "mossmage|hbw"];
let idx;
before(async () => {
	const base = (await fixtureIndex()).idx;
	const giver = {name: "Giver", source: "HBW", category: "G", optionalfeatureProgression: [{name: "Gifts", featureType: ["EI"], progression: {"*": 1}}], entries: []};
	idx = {
		...base,
		classes: new Map([...base.classes, [M, {...base.classes.get(W), name: "Mossmage", source: "HBW"}]]),
		feats: new Map([...base.feats, ["giver|hbw", giver]]),
	};
});

const levels = (...list) => list.map(entry => (Array.isArray(entry) ? {class: entry[0], hp: entry[1]} : {class: entry, hp: null}));
const hero = (list, over = {}) => ({...newCharacter({ruleset: "2024", name: "A"}), levels: levels(...list), ...over});
const classes = char => char.levels.map(l => l.class[0]).join("");
const PLUS_STR = {"feat:L5:asi:ability:alt": 0, "feat:L5:asi:ability": {str: 2}};

test("a new class comes with one level at the end, and the answers stay", () => {
	const start = hero([F, F, F, F], {choices: {"L4:asi": "tough|tst"}});
	const {char, result} = addClass(start, idx, W);
	assert.equal(classes(char), "ffffw");
	assert.deepEqual(char.choices, {"L4:asi": "tough|tst"});
	assert.deepEqual(result.sheet.classes.map(c => [c.name, c.level]), [["Fighter", 4], ["Wizard", 1]]);
	assert.equal(start.levels.length, 4, "the given character stays as it was");
	validateCharacter(char);
	for (const key of [F, "nobody|tst", null]) assert.throws(() => addClass(start, idx, key), RangeError, String(key));
	assert.throws(() => addClass(hero(Array(20).fill(F)), idx, W), RangeError, "20 levels are the most");
});

test("a new class does not take an answer that a lost level of another class left", () => {
	const lost = hero([F, F, F], {choices: {"L4:asi": "tough|tst", "feat:L4:asi:x": 1, "L1:class:skill:0": ["insight", "history"]}, pools: {"opt:feat|l4-asi:gifts": ["x"]}});
	const {char} = addClass(lost, idx, W);
	assert.deepEqual([char.choices, char.pools], [{"L1:class:skill:0": ["insight", "history"]}, {}]);
});

test("more levels of a class come at the end", () => {
	const {char, result} = setClassLevel(hero([F, W, W]), idx, F, 3);
	assert.equal(classes(char), "fwwff");
	assert.deepEqual(result.sheet.classes.map(c => c.level), [3, 2]);
	assert.throws(() => setClassLevel(char, idx, F, 19), RangeError, "21 levels in total");
	for (const bad of [0, 1.5, "2"]) assert.throws(() => setClassLevel(char, idx, F, bad), RangeError);
	assert.throws(() => setClassLevel(char, idx, B, 2), RangeError, "not a class of the character");
});

test("fewer levels in the middle: the answers of the later levels move with them", () => {
	// Fighter 1, Wizard 1, Fighter 2 to 4: the Ability Score Improvement of the Fighter stands at level 5.
	const start = hero([F, [W, 4], [F, 7], [F, 8], [F, 9], W], {
		choices: {"L5:asi": "ability score improvement|tst", ...PLUS_STR, "L1:fp:fighting-style:0": "defense|tst"},
	});
	const strength = evaluate(start, idx).sheet.scores.str;
	start.levels.splice(5, 0, {class: W, hp: 3});
	const {char, result} = setClassLevel(start, idx, W, 1);
	assert.deepEqual(char.levels.map(l => [l.class[0], l.hp]), [["f", null], ["w", 4], ["f", 7], ["f", 8], ["f", 9]]);
	assert.equal(result.sheet.scores.str, strength);

	const without = removeClass(char, idx, W);
	assert.deepEqual(without.char.levels.map(l => l.hp), [null, 7, 8, 9]);
	assert.deepEqual(without.char.choices, {
		"L4:asi": "ability score improvement|tst", "feat:L4:asi:ability:alt": 0, "feat:L4:asi:ability": {str: 2}, "L1:fp:fighting-style:0": "defense|tst",
	});
	assert.equal(without.result.sheet.scores.str, strength);
	validateCharacter(without.char);
});

test("the pools of a feat move too, and the answers of a removed level go", () => {
	const start = hero([F, W, F, F, F, W, W, W], {
		choices: {"L5:asi": "giver|hbw", "L8:asi": "tough|tst"}, pools: {"opt:feat|l5-asi:gifts": ["devil's sight|tst"]},
	});
	const lower = setClassLevel(start, idx, W, 3).char;
	assert.equal(classes(lower), "fwfffww");
	assert.deepEqual(lower.choices, {"L5:asi": "giver|hbw"}, "the wizard has no level 4 now");
	const {char, result} = removeClass(lower, idx, W);
	assert.deepEqual([char.choices, Object.keys(char.pools)], [{"L4:asi": "giver|hbw"}, ["opt:feat|l4-asi:gifts"]]);
	assert.ok(result.pools.some(p => p.id === "opt:feat|l4-asi:gifts"), "the engine knows the id");
});

test("a removed class takes its subclass, its spells and its lists along, and shared lists fit again", () => {
	const start = hero([F, M, M], {
		subclasses: {[F]: "a", [M]: "b"},
		pools: {[`spells:${M}:cantrips`]: ["light|tst"], [`opt:${M}:x`]: ["y"], [`opt:${M}|sub:x`]: ["y"], [`spells:${F}:cantrips`]: ["light|tst"]},
		choices: {[`cls:mossmage-hbw:spells:known:1:0`]: ["light|tst"], "L2:mc:skill:0": ["arcana"]},
	});
	const {char} = removeClass(start, idx, M);
	assert.deepEqual(char.subclasses, {[F]: "a"});
	assert.deepEqual(char.pools, {[`spells:${F}:cantrips`]: ["light|tst"]});
	assert.deepEqual(char.choices, {});
	assert.throws(() => removeClass(start, idx, F), RangeError, "the first class changes with pick");
	assert.throws(() => removeClass(start, idx, W), RangeError);
});

test("a party without weapon masteries: a class comes and goes without them, and the stored choices fit when they are back", () => {
	const guard = "mossguard|hbw";
	const moreSwords = ["Mossblade", "Fernblade", "Reedblade"].map(name => [`${name.toLowerCase()}|hbw`, {...idx.baseitems.get("longsword|tst"), name, source: "HBW"}]);
	const withGuard = {
		...idx,
		classes: new Map([...idx.classes, [guard, {...idx.classes.get(F), name: "Mossguard", source: "HBW"}]]),
		baseitems: new Map([...idx.baseitems, ...moreSwords]),
	};
	const [on, off] = [{}, {mastery: "off"}].map(variants => ({sourcePolicy: {mode: "all", list: [], variants}}));
	const masteries = result => result.pools.find(p => p.id === "mastery");
	const alone = masteries(evaluate(hero([W, F]), withGuard, on)).limit;
	const {limit, options} = masteries(evaluate(hero([W, F, guard]), withGuard, on));
	assert.ok(limit > alone && options.length >= limit, "both classes give masteries, and there are enough weapons");

	const added = addClass(hero([W, F]), withGuard, guard, off);
	assert.equal(masteries(added.result), undefined);
	assert.equal(added.result.features.some(f => f.name === "Weapon Mastery"), false);
	const start = {...added.char, pools: {mastery: options.slice(0, limit).map(o => o.value)}};
	for (const policy of [on, off]) {
		const {char} = removeClass(start, withGuard, guard, policy);
		assert.deepEqual(char.pools.mastery, start.pools.mastery.slice(0, alone));
	}
});

test("the plan keeps its later levels", () => {
	const plan = {levels: levels(F, W, F, F, F), subclasses: {}, choices: {"L5:asi": "tough|tst"}, pools: {}};
	const {char} = removeClass(hero([F, W, F], {plan}), idx, W);
	assert.deepEqual(char.plan.levels.map(l => l.class[0]).join(""), "ffff");
	assert.deepEqual(char.plan.choices, {"L4:asi": "tough|tst"});
});

test("one class only: a lower level keeps its answers for later, as before", () => {
	const start = hero([F, F, F, F], {choices: {"L4:asi": "tough|tst"}});
	assert.deepEqual(setClassLevel(start, idx, F, 2).char.choices, {"L4:asi": "tough|tst"});
});

test("2014: the same with a class of the old rules", () => {
	const start = {...hero([B, W, B, B, B]), ruleset: "2014", choices: {"L5:asi": {mode: "asi", bonuses: {str: 2}}}};
	const strength = evaluate(start, idx).sheet.scores.str;
	const {char, result} = removeClass(start, idx, W);
	assert.deepEqual(char.choices, {"L4:asi": {mode: "asi", bonuses: {str: 2}}});
	assert.equal(result.sheet.scores.str, strength);
});

test("party rule 'average only': a roll that moves with its level is no new roll", () => {
	const leveling = {mode: "free", averageHp: true, multiclass: true};
	const before = levels(F, W, [F, 9], [F, 4]);
	const problem = after => levelProblem(before, after, {leveling});
	assert.equal(problem(levels(F, [F, 9], [F, 4])), null);
	assert.equal(problem(levels(F, [F, 9], [F, 9])), "hp", "one roll counts once");
	assert.equal(problem(levels(F, [W, 4], [F, 9])), "hp", "a roll of another class");
});
