// Features of a subclass that stand behind more than one reference: a feature names another one, and that names more.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";

let bundle;
before(async () => {
	bundle = (await fixtureIndex()).res.json;
});

const SUB = {source: "HB", className: "Keeper", classSource: "HB", subclassShortName: "Oak", subclassSource: "HB", level: 1};
const ref = (name, level = 1) => ({type: "refSubclassFeature", subclassFeature: `${name}|Keeper|HB|Oak|HB|${level}`});

/** The index with an invented class. `list` are the features of its subclass, `parts` the ones that only a reference reaches, and `others` more subclasses. */
function indexOf ({list, parts = [], others = [], className = "Keeper"}) {
	const data = JSON.parse(JSON.stringify([list, parts]).replaceAll("|Keeper|", `|${className}|`)).map(fs => fs.map(f => ({...SUB, className, entries: [], ...f})));
	const all = JSON.parse(bundle);
	const place = {name: "Path", source: "HB", className, classSource: "HB", entries: []};
	all.race.push({name: "Folk", source: "HB", size: ["M"], speed: 30, entries: []});
	all.class.push({name: className, source: "HB", hd: {number: 1, faces: 8}, proficiency: ["str"], startingProficiencies: {armor: ["light", "medium", "shield"]},
		classFeatures: [1, 5].map(n => ({classFeature: `Path|${className}|HB|${n}`, gainSubclassFeature: true}))});
	all.classFeature.push(...[1, 5].map(level => ({...place, level})));
	all.subclass.push({name: "Oak", shortName: "Oak", source: "HB", className, classSource: "HB", subclassFeatures: data[0].map(f => `${f.name}|${className}|HB|Oak|HB|${f.level}`)});
	all.subclass.push(...others.map(name => ({name, shortName: name, source: "HB", className, classSource: "HB", subclassFeatures: []})));
	all.subclassFeature.push(...data.flat());
	return createIndex(all);
}

function run ({level = 6, char = {}, className = "Keeper", ...data}) {
	const key = `${className.toLowerCase()}|hb`;
	return evaluate({
		...newCharacter({ruleset: "2024", name: "Nested"}), species: {key: "folk|hb"}, abilities: {method: "manual", base: {str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 16}, rolled: null},
		levels: Array.from({length: level}, () => ({class: key, hp: null})), subclasses: {[key]: `${key}|oak|hb`}, ...char,
	}, indexOf({...data, className}));
}
const given = res => res.features.filter(f => f.subclass).map(f => f.name);
const count = (res, name) => given(res).filter(n => n === name).length;
/** The subclass "Oak" with one feature "First", which names "Second" with these entries. */
const deep = (entries, parts, more = {}) => ({list: [{name: "Oak", entries: [ref("First")]}], parts: [{name: "First", entries}, ...parts], ...more});

test("the character gets features behind two and more references, with their values", () => {
	const res = run(deep(["You gain these benefits.", ref("Second")], [{name: "Second", entries: ["You have darkvision with a range of 60 feet.", ref("Third")]}, {name: "Third", entries: ["You have resistance to cold damage."], skillProficiencies: [{any: 1}]}]));
	assert.deepEqual(given(res), ["Oak", "First", "Second", "Third"]);
	assert.deepEqual([res.sheet.senses.darkvision, res.sheet.resist], [60, ["cold"]]);
	assert.ok(res.choices.some(c => c.id === "L1:gain:third:skill:0"), "its Decision");
	assert.deepEqual(res.features.filter(f => f.subclass && !f.hiddenInList).map(f => f.name), ["Oak"], "the text of the first one shows the others");
});

test("a feature that two others name comes once, and a loop ends", () => {
	const twice = [{name: "First", entries: [ref("Shared")]}, {name: "Second", entries: [ref("Shared")]}, {name: "Shared", entries: ["Your speed increases by 10 feet.", ref("First"), ref("Shared"), ref("Oak")]}];
	const res = run({list: [{name: "Oak", entries: [ref("First"), ref("Second")]}], parts: twice});
	assert.deepEqual(given(res), ["Oak", "First", "Second", "Shared"]);
	assert.equal(res.sheet.speed.walk, 40);
	const own = run({list: [{name: "Oak", entries: ["You have resistance to fire damage.", ref("Oak"), ref("First")]}], parts: [{name: "First", entries: [ref("First")]}]});
	assert.ok(own.sheet.resist.includes("fire"));
	assert.equal(count(own, "First"), 1);
	assert.doesNotThrow(() => run(deep([ref("Second"), {type: "refSubclassFeature", subclassFeature: 5}, {type: "refSubclassFeature"}], [{name: "Second", entries: "text", level: "x"}])), "wrong types in homebrew");
});

test("a feature that the player picks gives no value, no Decision and no counter", () => {
	const wide = {entries: ["You have resistance to cold damage. Your speed increases by 5 feet.", "You can use this feature twice, and you regain all expended uses when you finish a long rest."], skillProficiencies: [{any: 1}], resist: ["acid"], ability: [{str: 2}]};
	const parts = [{name: "Expertise", ...wide}, {name: "Extra Attack", ...wide, entries: [...wide.entries, ref("Inner")]}, {name: "Inner", ...wide}];
	const models = [ref("Expertise"), ref("Extra Attack")];
	for (const entries of [
		["Choose one of the following models.", ...models],
		["When you finish a long rest, choose a model.", {type: "entries", name: "Models", entries: models}],
		["You can use one of the following effects of your choice.", {type: "options", entries: models}],
	]) {
		const res = run(deep(entries, parts));
		assert.deepEqual(given(res), ["Oak", "First", "Expertise", "Extra Attack", "Inner"]);
		assert.deepEqual([res.sheet.resist, res.sheet.speed.walk, res.sheet.resources, res.sheet.scores.str], [[], 30, [], 10]);
		assert.deepEqual([res.sheet.attacksPerAction, res.pools.filter(p => p.kind === "expertise").length, res.choices.filter(c => c.id.includes(":gain:")).length], [1, 0, 0]);
	}
});

test("a feature that works only in a state gives its uses, but no value", () => {
	const parts = [{name: "Extra Attack", entries: ["You have resistance to cold damage.", "You can use this feature twice, and you regain all expended uses when you finish a long rest."], skillProficiencies: [{any: 1}]}];
	const res = run(deep(["As a bonus action, you take a form for 1 minute, and you gain these benefits.", ref("Extra Attack")], parts));
	assert.deepEqual([res.sheet.resist, res.sheet.attacksPerAction, res.choices.filter(c => c.id.includes(":gain:")).length], [[], 1, 0]);
	assert.deepEqual(res.sheet.resources.map(r => [r.id, r.max]), [["res:extra-attack:keeper|hb", 2]]);
});

test("a feature with a state in one place and without one in another place counts", () => {
	const parts = [{name: "Form", entries: ["While you are in the form, you gain this.", ref("Skin")]}, {name: "Skin", entries: ["You have resistance to cold damage."]}, {name: "Later", entries: [ref("Skin")]}];
	const res = run({list: [{name: "Oak", entries: [ref("Form"), ref("Later")]}], parts});
	assert.deepEqual([count(res, "Skin"), res.sheet.resist], [1, ["cold"]]);
	const next = run({list: [{name: "Oak", entries: [ref("Form")]}, {name: "Fifth", level: 5, entries: [ref("Skin")]}], parts});
	assert.deepEqual([count(next, "Skin"), next.sheet.resist], [1, ["cold"]]);
	assert.equal(next.features.find(f => f.name === "Skin").origin.level, 5);
});

test("a nested feature comes at its own level, and one with its own place in the subclass waits for it", () => {
	const data = {list: [{name: "Oak", entries: [ref("First")]}, {name: "Own", level: 5, entries: ["Text."]}], parts: [{name: "First", entries: [ref("High", 4), ref("Own", 5)]}, {name: "High", level: 4, entries: ["You have resistance to cold damage."]}]};
	assert.deepEqual(given(run({...data, level: 3})), ["Oak", "First"]);
	const res = run(data);
	assert.deepEqual(given(res), ["Oak", "First", "High", "Own"]);
	assert.deepEqual(res.features.filter(f => f.subclass).map(f => f.origin.level), [1, 1, 4, 5]);
	assert.deepEqual(res.sheet.resist, ["cold"]);
});

test("a feature that introduces another subclass binds nothing with its words", () => {
	const elm = {subclassShortName: "Elm"};
	const res = run({
		list: [{name: "Oak", entries: ["Oak is identical to Elm.", {type: "refSubclassFeature", subclassFeature: "Elm|Keeper|HB|Elm|HB|1"}]}], others: ["Elm"],
		parts: [{name: "Elm", ...elm, entries: ["Keepers choose this path when they love trees.", {type: "refSubclassFeature", subclassFeature: "Extra Attack|Keeper|HB|Elm|HB|1"}]}, {name: "Extra Attack", ...elm, entries: ["You have resistance to cold damage."]}],
	});
	assert.deepEqual([res.sheet.resist, res.sheet.attacksPerAction], [["cold"], 2]);
});

const BARD = {className: "Bard", ...deep(["While you aren't wearing armor or wielding a {@item Shield|TST}, you gain the following benefits.", ref("Unarmored Defense"), ref("Hide")], [{name: "Unarmored Defense", entries: ["Test."]}, {name: "Hide", entries: ["You have resistance to cold damage."]}])};
const wear = (...items) => ({inventory: items.map((item, i) => ({id: `i${i}`, ref: item, qty: 1, equipped: true}))});

test("the Unarmored Defense of a bard's subclass counts only without armor and shield", () => {
	const res = run(BARD);
	assert.deepEqual([res.sheet.ac.value, res.sheet.ac.label], [15, "Unarmored Defense"], "10 + 2 Dexterity + 3 Charisma");
	assert.deepEqual(res.sheet.resist, [], "a value that needs a state is not on the sheet");
	assert.equal(run({...BARD, char: wear("shield|tst")}).sheet.ac.value, 14, "10 + 2 Dexterity + 2 shield");
	assert.deepEqual(run({...BARD, char: wear("leather armor|tst")}).sheet.ac.candidates.map(c => c.label), ["Leather Armor"]);
	assert.equal(run({className: "Bard", list: [{name: "Oak", entries: ["Text."]}]}).sheet.ac.value, 12, "another subclass has no formula");
	assert.equal(run({...BARD, char: {ruleset: "2014"}}).sheet.ac.value, 12, "no bard of 2014 has it");
	assert.equal(run({...BARD, className: "Keeper"}).sheet.ac.value, 12, "another class");
	assert.equal(run({...BARD, parts: [{...BARD.parts[0], entries: ["Choose one of these.", ref("Unarmored Defense")]}, ...BARD.parts.slice(1)]}).sheet.ac.value, 12, "a benefit that the player picks");
});

test("of two classes with Unarmored Defense, the one that came first counts", () => {
	const mixed = (...levels) => run({...BARD, char: {levels: levels.map(c => ({class: c, hp: null})), abilities: {method: "manual", base: {str: 10, dex: 14, con: 18, int: 10, wis: 10, cha: 16}, rolled: null}}}).sheet.ac.value;
	assert.equal(mixed("bard|hb", "barbarian|ts1"), 15);
	assert.equal(mixed("barbarian|ts1", "bard|hb"), 16);
});

test("an action behind two references is in the list once, with the id that it had", () => {
	const rows = res => res.sheet.actions.rows.filter(r => r.featureId.includes("|keeper|hb")).map(r => r.id);
	const strike = {name: "Strike", entries: ["As a bonus action, you strike."]};
	assert.deepEqual(rows(run(deep(["Text.", ref("Strike")], [strike]))), ["first|hb|keeper|hb|strike|bonus"]);
	assert.deepEqual(rows(run(deep(["Text.", {type: "options", entries: [ref("Strike")]}], [strike]))), ["strike|hb|keeper|hb||bonus"], "the list does not follow the options of a block");
	const two = {list: [{name: "Oak", entries: [ref("First"), ref("Second")]}], parts: [{name: "First", entries: [ref("Strike")]}, {name: "Second", entries: [ref("Strike")]}, strike]};
	assert.deepEqual(rows(run(two)), ["first|hb|keeper|hb|strike|bonus"]);
});
