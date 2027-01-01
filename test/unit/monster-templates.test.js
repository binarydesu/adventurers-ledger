// The templates of 5etools for monsters, such as "Skeleton": a copy of a monster names them in `_templates`.
// The official books of both rules versions and homebrew use the same file of templates.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {calculate, fillVariables} from "../../server/data/copy-creature.js";
import {applyCopy} from "../../server/data/copy.js";
import {buildMonsterIndex} from "../../server/data/monster-index.js";
import {monsterListRows} from "../../server/data/monster-stat.js";
import {formProblems} from "../../shared/engine/companions.js";

const cat = source => ({name: "Mock Cat", source, size: ["L"], type: "beast", ac: [12], hp: {average: 20, formula: "3d10 + 4"}, speed: {walk: 40}, cr: "2",
	str: 16, dex: 14, con: 12, int: 3, wis: 12, cha: 7, senses: ["darkvision 30 ft."], skill: {stealth: "+4"}, environment: ["forest"],
	action: [{name: "Claw", entries: ["{@atk mw} {@hit 5} to hit."]}]});
const bones = {name: "Bones", source: "TST", apply: {_root: {type: {type: "undead"}, speed: {walk: 20}}, _mod: {
	_: [{mode: "addSenses", senses: {type: "darkvision", range: 60}}, {mode: "addSkills", skills: {perception: 1, stealth: 1}}, {mode: "maxSize", max: "M"}],
	immune: {mode: "appendIfNotExistsArr", items: "poison"},
	action: [{mode: "scalarAddHit", scalar: 2}, {mode: "appendArr", items: {name: "Rattle", entries: [
		"<$title_short_name$> hits with {@hit <$to_hit__str$>} for <$damage_avg__2.5+str$> ({@damage 1d4<$damage_mod__str$>}), DC <$dc__con$>.",
	]}}],
}}};
/** A template can be a copy of another one. */
const oldBones = {name: "Old Bones", source: "TST", _copy: {name: "Bones", source: "TST", _mod: {_: {mode: "setProp", prop: "apply._root.speed", value: {walk: 10}}}}};
const copy = (name, source, template, more = {}) => ({name, source, ...more, _copy: {name: "Mock Cat", source: more.from || source, _templates: [{name: template, source: more.by || "TST"}]}});

const BREW = {id: "bt", name: "Brew", data: {
	_meta: {sources: [{json: "HBT", full: "Book of Bones", abbreviation: "HBT"}]},
	monsterTemplate: [{name: "Moss", source: "HBT", apply: {_root: {type: "plant"}}}, {name: "Bones", source: "TST", apply: {_root: {type: "ooze"}}}],
	monster: [copy("Brew Bones Cat", "HBT", "bones", {from: "TST"}), copy("Moss Cat", "HBT", "Moss", {from: "TS1", by: "HBT"}), copy("Lost Cat", "HBT", "Nothing", {from: "TST"})],
}};

let stats;
let index;
before(async () => {
	const dir = await writeFixtures(await tempDir("ledger-templates-"));
	const file = path.join(dir, "data/bestiary/bestiary-tst.json");
	const list = JSON.parse(await fs.readFile(file, "utf8"));
	for (const source of ["TST", "TS1"]) list.monster.push(cat(source), copy(`Bones Cat ${source}`, source, "Bones"), copy(`Slow Cat ${source}`, source, "Old Bones"));
	list.monster.push(copy("Fast Cat", "TST", "Bones", {speed: {walk: 90}}));
	await fs.writeFile(file, JSON.stringify(list));
	await fs.writeFile(path.join(dir, "data/bestiary/template.json"), JSON.stringify({monsterTemplate: [bones, oldBones]}));
	const res = await buildCompendium(new DataLoader({dir}), [BREW], () => {});
	stats = new Map(res.monsterStats.map(m => [m.name, m]));
	index = new Map(res.monsterIndex.map(m => [m.name, m]));
});

const text = name => JSON.stringify(stats.get(name));

for (const [rules, source] of [["2014", "TS1"], ["2024", "TST"]]) test(`${rules}: a template changes the type, the numbers and the actions of the copy`, () => {
	const name = `Bones Cat ${source}`;
	assert.equal(index.get(name).type, "undead");
	assert.equal(index.get(name).size, "M", "the largest size of the template");
	assert.deepEqual(index.get(name).speed, {walk: 20});
	for (const part of [/darkvision 60 ft\./, /poison/, /Bones cat|bones cat/i, /to hit|hits with/]) assert.match(text(name), part);
	assert.doesNotMatch(text(name), /<\$|NaN|darkvision 30/);
	assert.equal(index.get("Mock Cat").type, "beast", "the original stays");
	assert.deepEqual(index.get(`Slow Cat ${source}`).speed, {walk: 10}, "a template that is a copy of another one");
});

test("an undead copy of a beast is no form for Wild Shape", () => {
	const limits = {limit: {maxCr: 6, types: ["beast"]}};
	const problems = name => formProblems(index.get(name), limits);
	assert.ok(problems("Bones Cat TST").length > problems("Mock Cat").length);
});

test("what the copy says itself counts more than the template", () => {
	assert.deepEqual(index.get("Fast Cat").speed, {walk: 90});
});

test("homebrew uses the official templates and its own ones, and cannot replace an official one", () => {
	assert.equal(index.get("Brew Bones Cat").type, "undead");
	assert.equal(index.get("Moss Cat").type, "plant");
	assert.equal(index.get("Lost Cat").type, "beast", "without the template, the copy still shows");
});

test("the numbers of a template come from the creature", () => {
	const creature = {...cat("TST"), name: "Ancient Red Dragon, Ruler"};
	assert.equal(fillVariables("<$to_hit__str$>|<$dc__con$>|<$spell_dc__cha$>|<$damage_mod__cha$>|<$damage_avg__2.5*size_mult+str$>|<$size_mult__3$>", creature), "+5|11|8| - 2|8|6");
	assert.equal(fillVariables("<$title_short_name$>, <$short_name$>", creature), "The dragon, the dragon");
	assert.equal(fillVariables("<$short_name$>", {name: "Vela Storm", isNamedCreature: true}), "Vela");
	assert.equal(fillVariables("<$short_name$>", {name: "Vela", shortName: "Old One"}), "the old one");
	assert.equal(fillVariables("<$unknown$> <$dc__luck$> <$constructor$>", creature), "<$unknown$> <$dc__luck$> <$constructor$>");
});

test("a formula has numbers and signs only", () => {
	assert.deepEqual(["2+3*4", "(2+3)*4", "-2+5", "7/2", "2.5+-1"].map(calculate), [14, 20, 3, 3.5, 1.5]);
	for (const bad of ["", "alert(1)", "2+", "(2", "1/0", "2**3", "1 2)", `${"(".repeat(200)}1`]) assert.equal(calculate(bad), null, bad);
});

test("a template can change the experience points, which the list of the monsters then has", () => {
	const half = {mode: "scalarMultXp", scalar: 0.5, floor: true};
	const rows = [...["2", {cr: "2", xp: 25}].map(cr => mod("_", half, {cr})), {...cat("TST"), name: "Plain"}, {...cat("TS1"), cr: {cr: "0", xp: 0}}];
	assert.deepEqual(monsterListRows(buildMonsterIndex(rows.map((m, i) => ({...m, name: `M${i}`}))), [["2", 451]]).map(row => row[11]), [225, 12, undefined, 0]);
	assert.equal(monsterListRows(buildMonsterIndex([rows[0]]))[0][11], undefined, "without the table of the books");
});

/** A monster after one `_mod`, as 5etools does it. */
const mod = (prop, info, more = {}) => applyCopy({...cat("TST"), ...more}, {name: "C", source: "HBT", _brew: "b", _copy: {name: "Mock Cat", source: "TST", _mod: {[prop]: info}}}, [], {templates: new Map()});

test("spells of a monster can be added, replaced and removed", () => {
	const spellcasting = [{name: "Spellcasting", will: ["{@spell spark}"], daily: {1: ["{@spell bolt}"]}, spells: {1: {slots: 2, spells: ["{@spell mist}"]}}}];
	const trait = (mode, more) => mod("_", {mode, ...more}, {spellcasting}).spellcasting[0];
	assert.deepEqual(trait("addSpells", {will: ["{@spell light}"], spells: {1: {spells: ["{@spell arc}"]}}}).spells[1], {slots: 2, spells: ["{@spell arc}", "{@spell mist}"]});
	assert.deepEqual(trait("replaceSpells", {daily: {1: [{replace: "{@spell bolt}", with: ["{@spell storm}"]}]}}).daily, {1: ["{@spell storm}"]});
	assert.deepEqual(trait("removeSpells", {spells: {1: ["{@spell mist}"]}}).spells[1], {slots: 2, spells: []});
	assert.equal(mod("_", {mode: "addSpells", will: ["x"]})._copyIssue.includes("no such spellcasting"), true);
});

test("the bonus of a skill is a text, and a smaller number of the template does not count", () => {
	assert.deepEqual(mod("skill", {mode: "scalarAddProp", prop: "*", scalar: -2}).skill, {stealth: "+2"});
	assert.deepEqual(mod("_", {mode: "addSkills", skills: {stealth: 1}}, {skill: {stealth: "+9"}}).skill, {stealth: "+9"});
	assert.equal(mod("_", {mode: "addSaves", saves: {dex: 2}}).save.dex, "+6");
	assert.deepEqual(mod("_", {mode: "addSkills", skills: {constructor: 1, __proto__: 1}}).skill, {stealth: "+4"});
});

test("a copy does not take the places and the variants of its original without being told", () => {
	assert.equal(mod("_", []).environment, undefined);
	const kept = applyCopy(cat("TST"), {name: "C", source: "TST", _copy: {name: "Mock Cat", source: "TST", _preserve: {environment: true}}}, [], {templates: new Map()});
	assert.deepEqual(kept.environment, ["forest"]);
});
