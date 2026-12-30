// The collectors of the feats and of the optional features, through their own interface.
import {test} from "node:test";
import assert from "node:assert/strict";
import {createIndex} from "../../shared/engine/data-index.js";
import {collectorsFor} from "../helpers/collectors.mjs";

const option = (name, more = {}) => ({name, source: "HB", featureType: ["X"], entries: ["Nothing."], ...more});
const opens = (name, featureType) => ({optionalfeatureProgression: [{name, featureType: [featureType], progression: {1: 1, 5: 2}}]});
const idx = createIndex({
	sources: [{id: "HB", edition: "2014"}],
	class: [{name: "Sage", source: "HB", featProgression: [{name: "Style", category: ["FS:X"], progression: {2: 1}}]}],
	feat: [
		{name: "Resilient", source: "HB", ability: [{choose: {from: ["con", "wis"]}}], savingThrowProficiencies: [{str: true}], entries: []},
		{name: "Late", source: "HB", prerequisite: [{level: 8}], entries: []},
		{name: "Strong", source: "HB", prerequisite: [{ability: [{str: 15}]}], ...opens("Gifts", "X"), entries: []},
	],
	optionalfeature: [
		option("Again", {entries: ["You can take this option more than once."]}), option("Once"), option("More", {...opens("Second", "X")}),
	],
});
const collected = (char = {}) => collectorsFor({ruleset: "2014", ...char}, idx);
const labels = pool => pool.options.map(o => o.label);

test("a feat of the queue gives its fields, and it knows its place among the increases", () => {
	const {featQueue, feats, increases, proficiencies, features} = collected({choices: {"feat:a:ability": {wis: 1}}});
	increases.addEach({str: 1}, {type: "species"});
	const entry = {key: "resilient|hb", originId: "a", origin: {type: "background"}, level: 1};
	featQueue.add(entry);
	featQueue.add({key: "lost|hb", originId: "b"});
	featQueue.add({key: null, originId: "c"});
	feats.readQueue();
	assert.deepEqual([[...proficiencies.saves], entry.partsBefore, entry.partsAfter, features.all.map(f => f.name)], [["wis"], 1, 2, ["Resilient"]]);
	assert.deepEqual([feats.read.map(e => [e.originId, e.feat?.name]), feats.notes.list], [[["a", "Resilient"], ["b", undefined], ["c", undefined]], [{key: "warn.unknownFeat", params: {key: "lost|hb"}}]]);
});

test("a Decision offers the feats up to its level, and always the stored one", () => {
	const {featQueue} = collected();
	const names = (...args) => featQueue.optionsFor(...args).map(o => o.label);
	assert.deepEqual([names(null, 4), names(null, 4, "late|hb"), names(["EB"], 20)], [["Resilient", "Strong"], ["Late", "Resilient", "Strong"], []]);
});

test("a level table opens as many Decisions about feats as are due, each with an id of its own", () => {
	const {featQueue, decisions} = collected();
	const [numbers, ent] = [new Map(), {featProgression: [{name: "Fighting Style", category: ["FS"], progression: {}}]}];
	for (const count of [2, 1]) featQueue.chooseByLevel(ent, "L1", {type: "class", charLevel: 1}, 1, () => count, numbers);
	assert.deepEqual(decisions.choices.map(c => c.id), [0, 1, 2].map(n => `L1:fp:fighting-style:${n}`));
	assert.deepEqual(featQueue.waiting.map(e => e.key), [null, null, null]);
});

test("any feat means epic boons from level 19, and the styles that a class has reached", () => {
	const {featQueue, classes} = collected();
	const sage = idx.classes.get("sage|hb");
	classes.advance(sage);
	assert.deepEqual([featQueue.anyCategories(1), featQueue.anyCategories(19)], [["G", "O"], ["EB", "G", "O"]]);
	classes.advance(sage);
	assert.deepEqual(featQueue.anyCategories(1), ["G", "O", "FS:X"]);
});

test("the same Pool at a higher level has a higher limit, and each Pool is read once", () => {
	const {optionPools} = collected();
	const cls = opens("Gifts", "X");
	for (const level of [1, 5, 4]) optionPools.open(cls, "sage", level, {type: "class"});
	assert.deepEqual([optionPools.all.map(p => [p.id, p.limit]), optionPools.hasUnread], [[["opt:sage:gifts", 2]], true]);
	assert.deepEqual([optionPools.next().name, optionPools.next(), optionPools.hasUnread], ["Gifts", null, false]);
});

test("an option counts once, also from two Pools, and only its text allows one more pick", () => {
	const pools = {"opt:a:gifts": ["again|hb", "again|hb*2", "once|hb"], "opt:b:gifts": ["once|hb"]};
	const {optionPools, options, features, decisions, notes} = collected({pools});
	for (const owner of ["a", "b"]) optionPools.open({optionalfeatureProgression: [{name: "Gifts", featureType: ["X"], progression: {1: 3}}]}, owner, 1, {type: "class"});
	options.readPools();
	options.hideTaken();
	assert.deepEqual(features.all.map(f => f.name), ["Again", "Once"]);
	assert.deepEqual(notes.list.map(n => [n.params.name, n.params.code]), [["Once", "twice"]]);
	assert.deepEqual(labels(decisions.pools[0]), ["Again", "Again (×2)", "Again (×3)", "More", "Once"]);
});

test("a Pool that an option opens does not offer this option again", () => {
	const {optionPools, options, decisions} = collected({pools: {"opt:a:gifts": ["more|hb"]}});
	optionPools.open(opens("Gifts", "X"), "a", 1, {type: "class"});
	options.readPools();
	assert.deepEqual(decisions.pools.map(p => [p.id, labels(p)]), [["opt:a:gifts", ["Again", "More", "Once"]], ["opt:optf|more|hb:second", ["Again", "Once"]]]);
});

test("what the DM gives is never open, and its list follows what the character takes later", () => {
	const {options, optionPools, featQueue, decisions} = collected({pools: {"extra:feats": ["strong|hb", "lost|hb"], "opt:a:gifts": ["once|hb"]}});
	options.readExtras();
	const [extra, feats] = decisions.pools;
	optionPools.open(opens("Gifts", "X"), "a", 1, {type: "class"});
	options.readPools();
	assert.deepEqual([labels(extra), extra.optional, feats.value, featQueue.waiting.map(e => e.key)], [["Again", "More"], true, ["strong|hb"], ["strong|hb"]]);
});
