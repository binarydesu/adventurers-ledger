// The ability scores that count for the prerequisite of a feat: the scores before the feat.
import test from "node:test";
import assert from "node:assert/strict";
import {evaluate} from "../../shared/engine/evaluate.js";
import {fill} from "../../shared/engine/decisions.js";
import {newCharacter} from "../../shared/character.js";
import {fixtureIndex, seededRand} from "../helpers/helpers.mjs";

const {idx} = await fixtureIndex();

const own = {...idx, classes: new Map(idx.classes), races: new Map(idx.races), backgrounds: new Map(idx.backgrounds), feats: new Map(idx.feats), optionalfeatures: new Map(idx.optionalfeatures)};
const strong = [{ability: [{str: 13}]}];
const addFeat = (name, more) => own.feats.set(`${name.toLowerCase()}|tst`, {name, source: "TST", category: "G", entries: [], ...more});
addFeat("Self Made", {prerequisite: strong, ability: [{str: 1}]});
addFeat("Needs Might", {prerequisite: strong});
addFeat("Might", {ability: [{str: 1}]});
addFeat("Double", {ability: [{str: 1}], featProgression: [{name: "More", category: ["X"], progression: {"*": 1}}]});
addFeat("Inner", {category: "X", prerequisite: strong, ability: [{str: 1}]});
addFeat("Late Might", {category: "O", prerequisite: [{level: 8}, {ability: [{str: 13}]}]});
own.races.set("strong|tst", {name: "Strong", source: "TST", edition: "classic", size: ["M"], speed: 30, ability: [{str: 1}], entries: []});
own.races.set("gifted|tst", {name: "Gifted", source: "TST", size: ["M"], speed: 30, feats: [{"might|tst": true, "needs might|tst": true}], entries: []});
own.races.set("gifted late|tst", {name: "Gifted Late", source: "TST", size: ["M"], speed: 30, feats: [{"needs might|tst": true, "might|tst": true}], entries: []});
own.backgrounds.set("strong|tst", {name: "Strong", source: "TST", edition: "one", ability: [{str: 1}], entries: []});
own.optionalfeatures.set("strong option|tst", {name: "Strong Option", source: "TST", featureType: ["ZZ"], ability: [{str: 1}], entries: []});
own.optionalfeatures.set("feat option|tst", {name: "Feat Option", source: "TST", featureType: ["ZZ"], featProgression: [{name: "Gift", category: ["G"], progression: {"*": 1}}], entries: []});
// A class with a feat at levels 4 and 8, and with a Pool.
own.classes.set("trainee|tst", {
	name: "Trainee", source: "TST", hd: {number: 1, faces: 8}, proficiency: ["str", "con"], classFeatures: [],
	featProgression: [{name: "Gift", category: ["G"], progression: {4: 1, 8: 2}}], optionalfeatureProgression: [{name: "Test Pool", featureType: ["ZZ"], progression: {1: 2}}],
});

const L4 = "L4:fp:gift:0";
const L8 = "L8:fp:gift:0";
const POOL = "opt:trainee|tst:test-pool";
const hero = (str, {level = 8, choices = {}, ...more} = {}) => ({
	...newCharacter({ruleset: "2024", name: "P"}), abilities: {method: "manual", base: {str, dex: 10, con: 10, int: 10, wis: 10, cha: 10}},
	levels: Array.from({length: level}, () => ({class: "trainee|tst", hp: null})), choices, ...more,
});
/** The feats that the sheet warns about. */
const warned = char => evaluate(char, own).warnings.filter(w => w.key === "warn.featPrereq").map(w => w.params.feat);

test("a feat does not meet its own prerequisite", () => {
	const at = str => hero(str, {level: 4, choices: {[L4]: "self made|tst"}});
	assert.equal(evaluate(at(12), own).sheet.scores.str, 13);
	assert.deepEqual(warned(at(12)), ["Self Made"]);
	assert.deepEqual(warned(at(13)), []);
});

test("an increase counts from its level on", () => {
	assert.deepEqual(warned(hero(12, {choices: {[L4]: "might|tst", [L8]: "needs might|tst"}})), [], "an increase from level 4 counts at level 8");
	assert.deepEqual(warned(hero(12, {choices: {[L4]: "needs might|tst", [L8]: "might|tst"}})), ["Needs Might"], "an increase from level 8 does not count at level 4");
});

test("the 2014 rules: an Ability Score Improvement counts at the next feat", () => {
	own.classes.set("later|ts1", {...own.classes.get("trainee|tst"), name: "Later", source: "TS1", featProgression: [{name: "Gift", progression: {4: 1}}]});
	own.feats.set("old might|ts1", {name: "Old Might", source: "TS1", prerequisite: strong, entries: []});
	const levels = ["barbarian|ts1", "later|ts1"].flatMap(key => Array(4).fill({class: key, hp: null}));
	const old = choices => ({...hero(12, {choices: {[L8]: "old might|ts1", ...choices}}), ruleset: "2014", levels});
	assert.deepEqual(warned(old({"L4:asi": {mode: "asi", bonuses: {str: 2}}})), []);
	assert.deepEqual(warned(old({})), ["Old Might"]);
});

test("feats of the same level count in their order", () => {
	const second = "L8:fp:gift:1";
	assert.deepEqual(warned(hero(12, {choices: {[L8]: "might|tst", [second]: "needs might|tst"}})), []);
	assert.deepEqual(warned(hero(12, {choices: {[L8]: "needs might|tst", [second]: "might|tst"}})), ["Needs Might"]);
	assert.deepEqual(warned(hero(12, {level: 1, species: {key: "gifted|tst"}})), []);
	assert.deepEqual(warned(hero(12, {level: 1, species: {key: "gifted late|tst"}})), ["Needs Might"]);
	const more = `feat:${L4}:fp:more:0`;
	assert.deepEqual(warned(hero(12, {choices: {[L4]: "double|tst", [more]: "inner|tst"}})), [], "a feat that another feat gives comes after that feat");
	assert.deepEqual(warned(hero(11, {choices: {[L4]: "double|tst", [more]: "inner|tst", [L8]: "might|tst"}})), ["Inner"]);
});

test("the increases of species and background count", () => {
	const at4 = {level: 4, choices: {[L4]: "needs might|tst"}};
	assert.deepEqual(warned(hero(12, {...at4, background: {key: "strong|tst"}})), []);
	assert.deepEqual(warned(hero(12, {...at4, species: {key: "strong|tst"}})), ["Needs Might"], "2024: a species gives no increase");
	own.feats.set("old need|ts1", {name: "Old Need", source: "TS1", prerequisite: strong, entries: []});
	const old = {...hero(12, {species: {key: "strong|tst"}}), ruleset: "2014", levels: Array(4).fill({class: "barbarian|ts1", hp: null}), choices: {"L4:asi": {mode: "feat", feat: "old need|ts1"}}};
	assert.deepEqual(warned(old), []);
	assert.deepEqual(warned({...old, species: null}), ["Old Need"]);
});

test("items and active effects do not count, a custom modifier does", () => {
	const at4 = {level: 4, choices: {[L4]: "needs might|tst"}};
	const belt = hero(10, {...at4, inventory: [{id: "b", ref: "belt of test strength|tst", qty: 1, equipped: true, attuned: true}]});
	assert.ok(evaluate(belt, own).sheet.scores.str >= 13);
	assert.deepEqual(warned(belt), ["Needs Might"]);
	const effect = hero(10, {...at4, effects: [{id: "e", name: "Boost", changes: [{target: "ability.str", value: 4}]}]});
	effect.state = {...effect.state, activeEffects: ["e"]};
	assert.ok(evaluate(effect, own).sheet.scores.str >= 13);
	assert.deepEqual(warned(effect), ["Needs Might"]);
	assert.deepEqual(warned(hero(10, {...at4, customModifiers: [{id: "m", target: "ability.str", value: 3}]})), []);
});

test("an increase without a known level counts, and a feat from an optional feature does not count for itself", () => {
	assert.deepEqual(warned(hero(12, {choices: {[L4]: "needs might|tst"}, pools: {[POOL]: ["strong option|tst"]}})), []);
	const gift = "optf:feat-option-tst:fp:gift:0";
	const id = evaluate(hero(12, {pools: {[POOL]: ["feat option|tst"]}}), own).choices.find(c => c.origin?.type === "optionalfeature").id;
	assert.equal(id, gift);
	assert.deepEqual(warned(hero(12, {choices: {[gift]: "self made|tst"}, pools: {[POOL]: ["feat option|tst"]}})), ["Self Made"]);
	assert.deepEqual(warned(hero(12, {choices: {[gift]: "self made|tst", [L8]: "might|tst"}, pools: {[POOL]: ["feat option|tst"]}})), []);
	assert.deepEqual(warned(hero(12, {choices: {[gift]: "might|tst", [L4]: "needs might|tst"}, pools: {[POOL]: ["feat option|tst"]}})), []);
});

test("a feat from the DM has no level, so the final scores count", () => {
	assert.deepEqual(warned(hero(12, {level: 1, pools: {"extra:feats": ["self made|tst"]}})), []);
	assert.deepEqual(warned(hero(11, {level: 1, pools: {"extra:feats": ["self made|tst"]}})), ["Self Made"]);
	assert.deepEqual(warned(hero(12, {level: 4, choices: {[L4]: "needs might|tst"}, pools: {"extra:feats": ["might|tst"]}})), []);
});

test("a prerequisite with a level or an ability score still needs only one of them", () => {
	own.classes.set("early|tst", {...own.classes.get("trainee|tst"), name: "Early", featProgression: [{name: "Gift", category: ["O"], progression: {2: 1}}]});
	const at2 = str => ({...hero(str), levels: Array(8).fill({class: "early|tst", hp: null}), choices: {"L2:fp:gift:0": "late might|tst"}});
	assert.deepEqual([warned(at2(13)), warned(at2(12))], [[], ["Late Might"]]);
});

test("the random character takes no feat that the sheet warns about", () => {
	for (const [name, choices, re, feats] of [["later increase", {[L8]: "might|tst"}, L4, ["needs might|tst", "self made|tst"]], ["own increase", {}, L4, ["self made|tst", "needs might|tst"]]]) {
		for (let seed = 1; seed <= 40; ++seed) {
			const {char, result} = fill(hero(12, {choices}), own, {ids: [re], rand: seededRand(seed)});
			assert.ok(char.choices[re] && !feats.includes(char.choices[re]), `${name}, seed ${seed}`);
			assert.ok(!result.warnings.some(w => w.key === "warn.featPrereq"));
		}
	}
	// With the increase of an earlier level, the feat is open to it.
	const taken = Array.from({length: 120}, (_, i) => fill(hero(12, {choices: {[L4]: "might|tst"}}), own, {ids: [L8], rand: seededRand(i + 1)}).char.choices[L8]);
	assert.ok(taken.includes("needs might|tst"));
});

test("the random character in the 2014 rules does the same", () => {
	own.feats.set("old self|ts1", {name: "Old Self", source: "TS1", prerequisite: strong, ability: [{str: 1}], entries: []});
	const old = str => ({...hero(str), ruleset: "2014", levels: Array(4).fill({class: "barbarian|ts1", hp: null})});
	const taken = str => Array.from({length: 120}, (_, i) => fill(old(str), own, {ids: ["L4:asi"], rand: seededRand(i + 1)}).char.choices["L4:asi"].feat);
	assert.ok(!taken(12).includes("old self|ts1"));
	assert.ok(taken(13).includes("old self|ts1"));
});
