import test from "node:test";
import assert from "node:assert/strict";
import {areSteps, countedXp, levelIsReady, levelOfXp, levelProblem, mayReach, parseLeveling} from "../../shared/leveling.js";
import {levelXp} from "../../server/data/game-tables.js";
import {validateCharacter, newCharacter} from "../../shared/character.js";

const steps = Array.from({length: 20}, (_, i) => i * 100);
const xpRule = parseLeveling({mode: "xp", steps});
const milestone = parseLeveling({mode: "milestone"});
const levels = (n, cls = "fighter|tst") => Array.from({length: n}, () => ({class: cls, hp: null}));

test("leveling: the rule of a party is checked, and the usual one is null", () => {
	assert.equal(parseLeveling(null), null);
	assert.equal(parseLeveling({mode: "free"}), null);
	assert.deepEqual(parseLeveling({mode: "free", averageHp: true}), {mode: "free", averageHp: true, multiclass: true, steps: null});
	for (const bad of ["xp", [], {mode: "toString"}, {mode: "xp"}, {mode: "xp", steps: steps.slice(1)}, {mode: "xp", steps: [...steps].reverse()}, {mode: "xp", steps: steps.map(String)}]) assert.throws(() => parseLeveling(bad), JSON.stringify(bad));
	assert.equal(areSteps(steps.map((n, i) => (i === 5 ? 400 : n))), false, "two levels with the same points");
});

test("leveling: a level opens by the word of the game master or by experience points", () => {
	assert.equal(mayReach({leveling: null, level: 3}), 20);
	assert.equal(mayReach({leveling: milestone, granted: 3, level: 3}), 3);
	assert.equal(mayReach({leveling: milestone, granted: 4, level: 3, xp: 1900}), 4, "points do not count here");
	assert.equal(mayReach({leveling: milestone, granted: 2, level: 5}), 5, "nobody loses a level");
	assert.deepEqual([0, 99, 100, 250, 1e6].map(xp => levelOfXp(xp, steps)), [1, 1, 2, 3, 20]);
	assert.equal(mayReach({leveling: xpRule, granted: 3, level: 3, xp: 299}), 3);
	assert.equal(mayReach({leveling: xpRule, granted: 3, level: 3, xp: 300}), 4);
	assert.equal(mayReach({leveling: xpRule, granted: 5, level: 3, xp: 0}), 5);
	assert.equal(countedXp(null, 4, steps), 300, "a character that began at level 4");
});

test("leveling: the button lights up when a level is open", () => {
	assert.equal(levelIsReady({leveling: milestone, granted: 4, level: 3}), true);
	assert.equal(levelIsReady({leveling: milestone, granted: 3, level: 3, xp: 1900, steps}), false);
	assert.equal(levelIsReady({leveling: null, level: 3, xp: 300, steps}), true, "without a party, the own points count");
	assert.equal(levelIsReady({leveling: null, level: 3, xp: null, steps}), false);
	assert.equal(levelIsReady({leveling: null, level: 20, xp: 1e7, steps}), false);
	assert.equal(levelIsReady({leveling: null, level: 0, xp: 500, steps}), false);
});

test("leveling: what the rule does not allow", () => {
	const of = (before, after, leveling, more = {}) => levelProblem(before, after, {leveling, granted: 3, ...more});
	assert.equal(of(levels(3), levels(4), milestone), "locked");
	assert.equal(of(levels(3), levels(4), milestone, {granted: 4}), null);
	assert.equal(of(levels(3), levels(2), milestone), null, "a level less is always possible");
	assert.equal(of(levels(3), levels(4), null), null);
	const strict = parseLeveling({mode: "free", averageHp: true, multiclass: false});
	assert.equal(of(levels(3), [...levels(3), {class: "wizard|tst", hp: null}], strict), "multiclass");
	assert.equal(of(levels(3), levels(3, "wizard|tst"), strict), null, "another class for all levels");
	assert.equal(of(levels(3), [...levels(3), {class: "fighter|tst", hp: 9}], strict), "hp");
	const rolled = [{class: "fighter|tst", hp: null}, {class: "fighter|tst", hp: 9}];
	assert.equal(of(rolled, [...rolled, {class: "fighter|tst", hp: null}], strict), null, "an old roll stays");
});

test("leveling: the points of the levels come from the book, whatever the order of its columns", () => {
	const book = rows => ({data: [{type: "section", entries: [{type: "table", caption: "Character Advancement", rows}]}]});
	const one = levelXp({xphb: book(steps.map((n, i) => [String(i + 1), n.toLocaleString("en-US"), "+2"])), phb: null});
	const old = levelXp({xphb: null, phb: book(steps.map((n, i) => [String(n), String(i + 1), "+2"]))});
	assert.deepEqual(one, {2024: steps, 2014: steps});
	assert.deepEqual(old, one);
	for (const rows of [[], [["1", "0"]], steps.map((n, i) => [String(i + 1), "0"]), steps.map((n, i) => [String(i + 1), i === 7 ? "?" : String(n)]), "rows", [null]]) assert.deepEqual(levelXp({xphb: book(rows), phb: null}), {2024: null, 2014: null});
});

test("leveling: a character keeps its points, and only one that counts them has the field", () => {
	const char = newCharacter({name: "A"});
	assert.equal("xp" in validateCharacter(char).state, false);
	assert.equal(validateCharacter({...char, state: {...char.state, xp: 0}}).state.xp, 0);
	for (const xp of [-1, 1.5, "5", 1e9]) assert.throws(() => validateCharacter({...char, state: {...char.state, xp}}));
});
