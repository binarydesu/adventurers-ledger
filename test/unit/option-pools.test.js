// An optional feature in more than one Pool counts once, except where its text lets the player take it again.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex, seededRand} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {answer, fill, pick} from "../../shared/engine/decisions.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";
import en from "../../client/src/i18n/en.js";

const TOP = "opt:fighter|tst:top";
const SIDE = "opt:fighter|tst:side";
const DM = "extra:options";
const pool = (name, type, n = 1) => ({name, featureType: [type], progression: {"*": n}});
const gift = [{name: "Gift", category: ["O"], progression: {"*": 1}}];
const repeat = text => [{type: "entries", entries: [{type: "entries", name: "Again", entries: [text]}]}];

let idx;
before(async () => {
	const data = JSON.parse((await fixtureIndex()).res.json);
	data.class.find(c => c.name === "Fighter").optionalfeatureProgression = [pool("Top", "T1", 2), pool("Side", "T1", 2)];
	const add = (name, type, fields) => data.optionalfeature.push({name, source: "TST", featureType: [type], entries: [], ...fields});
	add("Skilled Hand", "T1", {skillProficiencies: [{choose: {from: ["arcana", "history"], count: 1}}], entries: ["Your speed increases by 5 feet."]});
	add("Plain", "T1");
	add("Many Gifts", "T1", {featProgression: gift, optionalfeatureProgression: [pool("Sub", "S")], entries: repeat("You can gain this invocation more than once. Each time you do so, choose a different feat.")});
	add("Old Words", "T1", {languageProficiencies: [{any: 1}], entries: ["You can learn this infusion multiple times; each time you do so, choose another language."]});
	add("Deep Skin", "T1", {entries: ["Your hit point maximum increases by 1, and it increases by 1 each time you gain a level.", {type: "entries", entries: ["If you take this option twice, your hit point maximum increases by 2 instead of 1, and it increases by 2 each time you gain a level."]}]});
	add("Mirror", "T1", {optionalfeatureProgression: [pool("Inside", "T1")]});
	add("Open Trait", "KIN", {featProgression: gift, optionalfeatureProgression: [pool("Sub", "S")]});
	add("Twin Trait", "KIN", {featProgression: gift, optionalfeatureProgression: [pool("Sub", "S")], entries: [{type: "entries", entries: ["If you take this trait twice, you learn one language of your choice."]}]});
	data.race.push({name: "Mirefolk", source: "TST", size: ["M"], speed: 30, entries: ["Build it around {@filter any two traits|optionalfeatures|source=TST|feature type=kin}."]});
	add("One", "S");
	add("Two", "S");
	idx = createIndex(data);
});

const fighter = (pools = {}, choices = {}, level = 1) => ({...newCharacter({ruleset: "2024", name: "A"}), levels: Array(level).fill({class: "fighter|tst", hp: null}), pools, choices});
const find = (res, id) => res.pools.find(p => p.id === id);
const offers = (res, id) => find(res, id).options.map(o => o.value);
const count = (res, name) => res.features.filter(f => f.name === name).length;
const notes = res => res.warnings.filter(w => w.params.code === "twice").map(w => w.params.name);
const eachIdOnce = res => { for (const list of [res.choices, res.pools]) assert.equal(new Set(list.map(d => d.id)).size, list.length); };

test("an option in two Pools counts once, and the second pick stays and has a note", () => {
	const once = evaluate(fighter({[TOP]: ["skilled hand|tst"]}, {"optf:skilled-hand-tst:skill:0": ["arcana"]}), idx);
	const char = validateCharacter(fighter({[TOP]: ["skilled hand|tst"], [SIDE]: ["skilled hand|tst"]}, {"optf:skilled-hand-tst:skill:0": ["arcana"]}));
	const res = evaluate(char, idx);
	assert.equal(count(res, "Skilled Hand"), 1);
	assert.deepEqual(res.choices.filter(c => c.id === "optf:skilled-hand-tst:skill:0").map(c => c.value), [["arcana"]]);
	assert.deepEqual(res.sheet, once.sheet);
	assert.deepEqual([find(res, TOP).value, find(res, SIDE).value], [["skilled hand|tst"], ["skilled hand|tst"]]);
	assert.deepEqual([notes(res), notes(once)], [["Skilled Hand"], []]);
	assert.ok(en["finding.twice"]);
	eachIdOnce(res);
	// The player takes the second pick out, and then it is gone from this list.
	const {result} = answer(char, idx, SIDE, ["plain|tst"]);
	assert.deepEqual([notes(result), offers(result, SIDE).includes("skilled hand|tst")], [[], false]);
});

test("no other Pool offers an option that the character has", () => {
	const all = offers(evaluate(fighter(), idx), TOP);
	assert.ok(all.includes("plain|tst"));
	const without = all.filter(v => v !== "plain|tst");
	for (const [id, others] of [[TOP, [SIDE]], [SIDE, [TOP]], [DM, [TOP, SIDE]]]) {
		const res = evaluate(fighter({[id]: ["plain|tst"]}), idx);
		assert.ok(offers(res, id).includes("plain|tst"), id);
		for (const other of others) assert.deepEqual(offers(res, other), without, `${id} ${other}`);
		if (id !== DM) assert.ok(!offers(res, DM).includes("plain|tst"));
	}
});

test("an option from the DM that a Pool has too stays in both and counts once", () => {
	const res = evaluate(fighter({[TOP]: ["plain|tst"], [DM]: ["plain|tst"]}), idx);
	assert.deepEqual([count(res, "Plain"), find(res, DM).value, notes(res)], [1, ["plain|tst"], ["Plain"]]);
});

test("an option does not stand in the Pool that it opens", () => {
	const id = "opt:optf|mirror|tst:inside";
	const res = evaluate(fighter({[TOP]: ["mirror|tst"], [id]: ["mirror|tst"]}), idx);
	assert.deepEqual([count(res, "Mirror"), offers(res, id).includes("mirror|tst"), find(res, id).value, notes(res)], [1, false, [], ["Mirror"]]);
	eachIdOnce(res);
});

test("an option that its text allows more than once works in each Pool, with Decisions of its own", () => {
	const first = "optf:many-gifts-tst:fp:gift:0";
	const second = "optf:many-gifts-tst-2:fp:gift:0";
	const pools = {[TOP]: ["many gifts|tst"], [SIDE]: ["many gifts|tst"], "opt:optf|many gifts|tst:sub": ["one|tst"], "opt:optf|many gifts|tst*2:sub": ["two|tst"]};
	const res = evaluate(validateCharacter(fighter(pools, {[first]: "alert|tst", [second]: "initiate|tst"})), idx);
	assert.deepEqual(res.choices.filter(c => /:fp:gift:/.test(c.id)).map(c => [c.id, c.value]), [[first, "alert|tst"], [second, "initiate|tst"]]);
	assert.deepEqual(["Many Gifts", "Alert", "Initiate", "One", "Two"].map(n => count(res, n)), [1, 1, 1, 1, 1]);
	assert.deepEqual(notes(res), []);
	eachIdOnce(res);
	assert.ok(offers(evaluate(fighter({[TOP]: ["many gifts|tst"]}), idx), SIDE).includes("many gifts|tst"));
	const words = evaluate(fighter({[TOP]: ["old words|tst"], [SIDE]: ["old words|tst"]}), idx);
	assert.deepEqual(words.choices.filter(c => /old-words/.test(c.id)).map(c => c.id), ["optf:old-words-tst:language:0", "optf:old-words-tst-2:language:0"]);
});

test("the text for a second pick counts in a second Pool, and a third pick counts no more", () => {
	const hp = pools => evaluate(fighter(pools, {}, 5), idx).sheet.hp.max;
	const none = hp({});
	assert.equal(hp({[TOP]: ["deep skin|tst"]}), none + 5);
	assert.equal(hp({[TOP]: ["deep skin|tst"], [SIDE]: ["deep skin|tst"]}), none + 10);
	const third = evaluate(fighter({[TOP]: ["deep skin|tst"], [SIDE]: ["deep skin|tst"], [DM]: ["deep skin|tst"]}, {}, 5), idx);
	assert.deepEqual([third.sheet.hp.max, notes(third)], [none + 10, ["Deep Skin"]]);
});

test("random Answers do not take an option in two Pools", () => {
	for (let seed = 1; seed <= 40; seed++) {
		const {result} = fill(fighter(), idx, {rand: seededRand(seed)});
		assert.deepEqual([notes(result), result.pools.filter(p => p.missing).length], [[], 0], String(seed));
	}
});

const mirefolk = (traits, pools = {}, choices = {}) => ({...fighter({"species:traits": traits, ...pools}, choices), species: {key: "mirefolk|tst"}});

test("a species trait opens its Pool and its feat choice, and the stored Answers count", () => {
	const [sub, feat] = ["opt:optf|open trait|tst:sub", "species:trait:open-trait-tst:fp:gift:0"];
	const open = evaluate(mirefolk(["open trait|tst"]), idx);
	assert.deepEqual([find(open, sub)?.missing, open.choices.find(c => c.id === feat)?.missing], [true, true]);
	const char = validateCharacter(mirefolk(["open trait|tst"], {[sub]: ["one|tst"]}, {[feat]: "alert|tst"}));
	const res = evaluate(char, idx);
	assert.deepEqual([find(res, sub).value, res.choices.find(c => c.id === feat).value], [["one|tst"], "alert|tst"]);
	assert.deepEqual(["Open Trait", "One", "Alert"].map(n => count(res, n)), [1, 1, 1]);
	eachIdOnce(res);
	const other = pick(char, idx, "species", "testling|tst").char;
	assert.deepEqual([other.pools, other.choices], [{}, {}], "a new species takes the Answers with it");
});

test("the Pools of a species trait change no other id", () => {
	const ids = traits => evaluate(mirefolk(traits, {[TOP]: ["mirror|tst"]}), idx).pools.map(p => p.id);
	const before = ids([]);
	assert.deepEqual(before.filter(id => /^(species|opt|extra):/.test(id)), ["species:traits", TOP, SIDE, "opt:optf|mirror|tst:inside", DM, "extra:feats"]);
	assert.deepEqual(ids(["open trait|tst"]).filter(id => id !== "opt:optf|open trait|tst:sub"), before);
});

test("a trait that the player takes twice opens its Pool and its feat choice once", () => {
	const res = evaluate(mirefolk(["twin trait|tst", "twin trait|tst*2"]), idx);
	assert.deepEqual(find(res, "species:traits").value.length, 2);
	assert.deepEqual(res.pools.filter(p => /twin/.test(p.id)).map(p => [p.id, p.limit]), [["opt:optf|twin trait|tst:sub", 1]]);
	assert.deepEqual(res.choices.filter(c => /twin/.test(c.id)).map(c => c.id), ["species:trait:twin-trait-tst:fp:gift:0", "species:trait:twin-trait-tst-2:language:0"]);
	eachIdOnce(res);
});

test("the same Pool offers an option again after a pick, as often as its text allows", () => {
	const [first, second] = ["optf:many-gifts-tst:fp:gift:0", "optf:many-gifts-tst-2:fp:gift:0"];
	assert.ok(!offers(evaluate(fighter(), idx), TOP).includes("many gifts|tst*2"), "not before the first pick");
	const one = fighter({[TOP]: ["many gifts|tst"]}, {[first]: "alert|tst"});
	const before = evaluate(one, idx);
	assert.deepEqual(find(before, TOP).options.filter(o => o.entity.key === "many gifts|tst").map(o => [o.value, o.label]), [["many gifts|tst", "Many Gifts"], ["many gifts|tst*2", "Many Gifts (×2)"]]);
	const {char, result} = answer(one, idx, TOP, ["many gifts|tst", "many gifts|tst*2"]);
	validateCharacter(char);
	assert.deepEqual(result.choices.filter(c => /:fp:gift:/.test(c.id)).map(c => [c.id, c.value]), [[first, "alert|tst"], [second, null]]);
	assert.deepEqual([find(result, TOP).missing, notes(result), count(result, "Many Gifts")], [false, [], 1]);
	assert.deepEqual(result.pools.filter(p => /optf/.test(p.id)).map(p => p.id), ["opt:optf|many gifts|tst:sub", "opt:optf|many gifts|tst*2:sub"]);
	assert.deepEqual(evaluate({...char, pools: {[TOP]: ["many gifts|tst*2", "many gifts|tst"]}}, idx).choices.map(c => c.id), result.choices.map(c => c.id), "the order in the list does not matter");
	assert.deepEqual(find(evaluate(fighter({[TOP]: ["many gifts|tst*2"]}), idx), TOP).value, [], "a second pick needs the first one");
	eachIdOnce(result);
});

test("an option that its text allows once or twice stands no more often in a Pool", () => {
	const plain = evaluate(fighter({[TOP]: ["plain|tst"]}), idx);
	for (const id of [TOP, SIDE, DM]) assert.ok(!offers(plain, id).some(v => v.startsWith("plain|tst*")), id);
	assert.deepEqual(find(evaluate(fighter({[TOP]: ["plain|tst", "plain|tst*2"]}), idx), TOP).value, ["plain|tst"]);
	const hp = pools => evaluate(fighter(pools, {}, 5), idx).sheet.hp.max;
	const twice = evaluate(fighter({[TOP]: ["deep skin|tst", "deep skin|tst*2"]}, {}, 5), idx);
	assert.equal(twice.sheet.hp.max, hp({}) + 10);
	assert.ok(!twice.pools.some(p => p.options.some(o => o.value === "deep skin|tst*3")));
	assert.ok(!offers(twice, SIDE).includes("deep skin|tst"), "two picks are all");
	const both = evaluate(fighter({[TOP]: ["deep skin|tst"], [SIDE]: ["deep skin|tst"]}, {}, 5), idx);
	for (const id of [TOP, SIDE]) assert.ok(!offers(both, id).includes("deep skin|tst*2"), id);
});

test("the Pool of the DM offers an option again too", () => {
	const res = evaluate(fighter({[DM]: ["old words|tst", "old words|tst*2"]}), idx);
	assert.deepEqual(find(res, DM).value, ["old words|tst", "old words|tst*2"]);
	assert.deepEqual(res.choices.filter(c => /old-words/.test(c.id)).map(c => c.id), ["extra:old-words-tst:language:0", "extra:old-words-tst-2:language:0"]);
	assert.ok(offers(res, DM).includes("old words|tst*3"));
	assert.ok(!offers(res, DM).includes("plain|tst*2"));
	eachIdOnce(res);
});
