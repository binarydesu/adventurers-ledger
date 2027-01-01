// The monster browser: the light list of the server, and the rows, filters and Wild Shape preset of the client.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {wildShapeInfo, formProblems} from "../../shared/engine/companions.js";
import {newCharacter} from "../../shared/character.js";
import {monsterListAnswer, monsterListRows, monsterTags} from "../../server/data/monster-stat.js";
import {rowMatches, sameFilterState} from "../../client/src/lib/filter-logic.js";
import {NO_CR, decodeMonsterList, monsterRow, monsterColumns, monsterFilterDefs, familiarForms, familiarPreset, wildShapePreset} from "../../client/src/lib/monster-list.js";
import {allowedMonsters} from "../../client/src/lib/monster-list.js";
import {defaultCoreSources} from "../../shared/engine/core-books.js";

let res;
let idx;
before(async () => {
	({res, idx} = await fixtureIndex());
});

const t = key => key;
const served = () => JSON.parse(res.monsterList.json).monsters;
const entries = () => decodeMonsterList(JSON.parse(res.monsterList.json));
const druidInfo = level => wildShapeInfo(evaluate({...newCharacter({ruleset: "2014", name: "Dru"}), levels: Array.from({length: level}, () => ({class: "druid|ts1", hp: null}))}, idx));

/** An index entry as compendium.js builds it. */
const indexed = (over = {}) => ({k: "mock thing|tst", name: "Mock Thing", source: "TST", cr: "1/4", size: "M", type: "beast", hp: 7, speed: {walk: 30}, ...over});

// --- Server: the light list -------------------------------------------------------------------------

test("the list has one short row for every monster: name, source, CR, size, type, hit points and movement", () => {
	const rows = served();
	assert.equal(rows.length, res.monsterIndex.length);
	const row = name => rows.find(r => r[0] === name);
	assert.deepEqual(row("Mock Wolf"), ["Mock Wolf", "TST", "1/4", "M", "beast", 11, ""]);
	assert.deepEqual(row("Mock Imp"), ["Mock Imp", "TST", "1", "T", "fiend", 10, "f"]);
	assert.deepEqual(row("Mock Crocodile")[6], "s");
	assert.deepEqual(row("Mock Bear")[6], "c");
});

test("the list has no stat blocks, and it is compressed once with its own ETag", () => {
	assert.ok(!res.monsterList.json.includes("Sharp Nose"), "no traits");
	assert.ok(!res.monsterList.json.includes("Bite"), "no actions");
	assert.ok(res.monsterList.json.length < res.monsterStats.length * 160, `short rows (${res.monsterList.json.length} bytes)`);
	assert.equal(zlib.gunzipSync(res.monsterList.gzip).toString(), res.monsterList.json);
	assert.match(res.monsterList.etag, /^"[\w-]{20,}"$/);
	assert.notEqual(res.monsterList.etag, res.etag);
});

test("hostile monster data gives bounded rows of plain values and never throws", () => {
	const rows = monsterListRows([
		indexed({name: 5}),
		indexed({source: {}}),
		null,
		indexed({k: "a|tst", name: "A", cr: "None", size: {}, type: {choose: ["Celestial", 5, "fiend"]}, hp: "7", speed: null}),
		indexed({k: "b|tst", name: "B", cr: {cr: "2"}, size: "S/X/M", type: {toString: 1}, hp: 1e12, speed: {walk: 30, fly: 60, swim: 20, climb: 10, burrow: 5}}),
		indexed({k: "c|tst", name: "C", cr: 3, size: "<b>", type: "<img src=x>".repeat(50), hp: -4}),
		indexed({k: "d|tst", name: "D", cr: "<script>", type: null}),
		indexed({k: `${"x".repeat(500)}|tst`, name: "X".repeat(500)}),
	]);
	assert.deepEqual(rows[0], ["A", "TST", null, "", ["celestial", "fiend"], null, ""]);
	assert.deepEqual(rows[1], ["B", "TST", "2", "SM", "", 99999, "fscb"]);
	assert.equal(rows[2][2], "3");
	assert.equal(rows[2][3], "");
	assert.ok(rows[2][4].length <= 40);
	assert.equal(rows[2][5], 0);
	assert.deepEqual([rows[3][2], rows[3][4]], [null, ""]);
	assert.equal(rows[4][0].length, 120);
	assert.equal(rows[4][7], `${"x".repeat(500)}|tst`, "a cut name keeps the key of the stat block");
	assert.equal(rows.length, 5, "entries without a name or a source are left out");
});

test("the spellings of a place become one place", () => {
	const places = list => monsterListRows([indexed({places: list})])[0][8];
	assert.deepEqual(places(["Hills", "hill", "Coast", "coastal", "grasslands", "Swamp", "Any"]), ["hill", "coastal", "grassland", "swamp", "any"]);
	assert.deepEqual(places(["planar (fey)", "planar, feywild", "Planar (Elemental Plane of Fire)", "planar"]), ["planar, feywild", "planar, fire", "planar"]);
	assert.deepEqual(places(["badlands", "constructor", "__proto__"]), ["badlands", "constructor", "__proto__"]);
});

test("a key stands in the list once, with the entry that the stat blocks use (the last one)", () => {
	const rows = monsterListRows([indexed({hp: 1}), indexed({hp: 2})]);
	assert.equal(rows.length, 1);
	assert.equal(rows[0][5], 2);
});

// --- Client: entries and rows -------------------------------------------------------------------------

test("the client reads the list back with the keys of the stat blocks", () => {
	const list = entries();
	assert.deepEqual(list.map(m => m.k).sort(), res.monsterIndex.map(m => m.k).sort());
	const eagle = list.find(m => m.name === "Mock Eagle");
	assert.deepEqual([eagle.cr, eagle.crNum, eagle.type, eagle.sizes, eagle.hp, eagle.speed], ["1/2", 0.5, "beast", ["S"], 14, {fly: true}]);
	assert.deepEqual(decodeMonsterList({monsters: [["Long", "TST", null, "", "", null, "", "other key|tst"]]}).map(m => [m.k, m.crNum]), [["other key|tst", 0]]);
});

test("a broken answer gives an empty list, and broken rows are left out", () => {
	for (const bad of [null, {}, {monsters: "no"}, {monsters: [5, null, ["only a name"], [1, 2, 3, 4, 5, 6, 7]]}]) assert.deepEqual(decodeMonsterList(bad), []);
});

test("a row has the five columns of the list and the values of the filters", () => {
	assert.deepEqual(monsterColumns(t).map(c => c.id), ["name", "cr", "type", "size", "source"]);
	const row = monsterRow(entries().find(m => m.name === "Mock Eagle"));
	assert.equal(row.key, "mock eagle|tst");
	assert.deepEqual(row.cells, {name: "Mock Eagle", cr: "1/2", type: "Beast", size: "Small", source: "TST"});
	const {cr, type, size, move, source, hp, ac, dex} = row.values;
	assert.deepEqual({cr, type, size, move, source, hp, ac, dex}, {cr: 0.5, type: ["beast"], size: ["S"], move: ["fly"], source: "TST", hp: 14, ac: res.monsterIndex.find(m => m.k === row.key).ac, dex: res.monsterIndex.find(m => m.k === row.key).abil[1]});
	assert.equal(row.sub, "Small beast");
	const odd = monsterRow(decodeMonsterList({monsters: [["Spirit", "TST", null, "SM", ["celestial", "fiend"], null, ""]]})[0]);
	assert.deepEqual([odd.cells.cr, odd.cells.type, odd.cells.size], ["—", "Celestial or fiend", "Small/Medium"]);
	assert.deepEqual([odd.values.cr, odd.values.misc, odd.values.type, odd.values.size], [0, [NO_CR], ["celestial", "fiend"], ["S", "M"]]);
});

test("CR sorts as a number, and a monster without CR comes last", () => {
	const list = decodeMonsterList({monsters: [null, "10", "1/2", "2", "1/8", "1", "0", "1/4"].map((cr, i) => [`M${i}`, "TST", cr, "M", "beast", 1, ""])});
	const sorted = list.map(m => monsterRow(m)).sort((a, b) => a.sort.cr - b.sort.cr).map(r => r.cells.cr);
	assert.deepEqual(sorted, ["0", "1/8", "1/4", "1/2", "1", "2", "10", "—"]);
});

test("size sorts from Tiny to Gargantuan", () => {
	const list = decodeMonsterList({monsters: ["G", "T", "H", "S", "L", "M"].map((s, i) => [`M${i}`, "TST", "1", s, "beast", 1, ""])});
	const sorted = list.map(m => monsterRow(m)).sort((a, b) => a.sort.size - b.sort.size).map(r => r.cells.size);
	assert.deepEqual(sorted, ["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"]);
});

test("without more data, the filter groups are CR, type, hit points, size, movement and source", () => {
	const list = decodeMonsterList({monsters: [["A", "TST", "10", "G", "beast", 1, ""], ["B", "XXX", null, "T", ["fiend", "fey"], 1, "f"], ["C", "TST", "1/8", "M", "dragon", 1, ""], ["D", "TST", "2", "M", "", 30, ""]]});
	const defs = monsterFilterDefs(list.map(m => monsterRow(m)), t);
	assert.deepEqual(defs.map(d => d.id), ["cr", "type", "hp", "misc", "size", "move", "source"]);
	const values = id => defs.find(d => d.id === id).options.map(o => o.value);
	assert.deepEqual(values("cr"), [0, 0.125, 2, 10]);
	assert.deepEqual(defs.find(d => d.id === "cr").options.map(o => o.label), ["0", "1/8", "2", "10"]);
	assert.deepEqual(values("misc"), [NO_CR]);
	assert.deepEqual(values("type"), ["beast", "dragon", "fey", "fiend"]);
	assert.deepEqual(values("size"), ["T", "M", "G"]);
	assert.deepEqual(values("move"), ["fly", "swim", "climb", "burrow"], "the movement group always has all four, so that a limit can exclude them");
	assert.deepEqual(values("source"), ["TST", "XXX"]);
});

test("the filter groups keep the values of a preset that no monster has", () => {
	const rows = [monsterRow(decodeMonsterList({monsters: [["A", "TST", "5", "M", "fiend", 1, ""]]})[0])];
	const preset = {type: {beast: "in"}, cr: {to: 0.5}};
	const defs = monsterFilterDefs(rows, t, preset);
	assert.deepEqual(defs.find(d => d.id === "type").options.map(o => o.value), ["beast", "fiend"]);
	assert.deepEqual(defs.find(d => d.id === "cr").options.map(o => o.label), ["1/2", "5"]);
});

// --- The further filters, as on the bestiary page of 5etools --------------------------------------------

const RAW = {
	name: "Mock Horror", source: "TST", type: {type: "fiend", tags: ["Demon", {tag: "elf", prefix: "wood"}]}, group: ["Horrors"],
	resist: ["cold", {resist: ["fire", {special: "x"}], note: "while bloodied"}], immune: ["poison"], conditionImmune: ["poisoned", {conditionImmune: ["charmed"]}],
	traitTags: ["Pack Tactics"], actionTags: ["Multiattack"], miscTags: ["AOE", "XYZ"], legendary: [{name: "a"}], spellcastingTags: ["CW"], alignment: ["C", "E"],
	save: {dex: "+4"}, skill: {perception: "+3", other: [{}]}, senses: ["darkvision 60 ft."], languageTags: ["AB", "TP"], damageTags: ["F"], damageTagsSpell: ["C", "F"],
	conditionInflict: ["prone"], savingThrowForced: ["dexterity"],
};

test("the list has the words of the further filters, each word once", () => {
	const k = "mock horror|tst";
	const index = [indexed({k, name: "Mock Horror", ac: 17, passive: 13, abil: [10, 18, 12, 8, 14, 16], speed: {walk: 30, fly: 60}}), indexed({hp: 12, ac: 11, passive: 10, abil: [11, 11, 11, 11, 11, 11], speed: {walk: 30}, places: ["forest"]})];
	const answer = JSON.parse(JSON.stringify(monsterListAnswer(index, new Map([[k, RAW]]))));
	assert.equal(new Set(answer.tags).size, answer.tags.length);
	const [entry, plain] = decodeMonsterList(answer);
	const {values} = monsterRow(entry);
	assert.deepEqual([values.ac, values.passive, values.fastest, values.str, values.dex, values.cha], [17, 13, 60, 10, 18, 16]);
	const {tag, family, resist, immune, conditionImmune, trait, action, misc, casting, alignment, save, skill, sense, language, damage, condition, forced} = values;
	assert.deepEqual({tag, family, resist, immune, conditionImmune, trait, action, misc, casting, alignment, save, skill, sense, language, damage, condition, forced}, {
		tag: ["demon", "elf"], family: ["Horrors"], resist: ["cold", "fire"], immune: ["poison"], conditionImmune: ["poisoned", "charmed"], trait: ["Pack Tactics"], action: ["Multiattack"],
		misc: ["Legendary actions", "Areas of effect"], casting: ["Wizard"], alignment: ["chaotic", "evil"], save: ["dex"], skill: ["perception"], sense: ["darkvision"], language: ["Abyssal", "Telepathy"],
		damage: ["fire", "cold"], condition: ["prone"], forced: ["dex"],
	});
	assert.equal(monsterRow(plain).values.resist, undefined);
	assert.deepEqual(monsterRow(plain).values.place, ["forest"]);
	const defs = monsterFilterDefs([entry, plain].map(m => monsterRow(m)), t);
	assert.deepEqual(defs.filter(d => d.kind === "range").map(d => d.id), ["cr", "ac", "hp", "passive", "fastest", "str", "dex", "con", "int", "wis", "cha"]);
	assert.deepEqual(defs.find(d => d.id === "place").options, [{value: "forest", label: "Forest"}]);
	assert.equal(rowMatches(monsterRow(entry), {ac: {from: 15}, resist: {fire: "in"}, language: {Common: "out"}}, {}, "and"), true);
	assert.equal(rowMatches(monsterRow(entry), {ac: {from: 18}}, {}, "and"), false);
});

test("hostile data gives only plain words, and a broken answer gives no words", () => {
	const loop = {resist: []};
	loop.resist.push(loop);
	const bad = {name: "x", source: "y", type: 5, group: [{}, 5], resist: loop.resist, immune: "fire", alignment: [{alignment: [{alignment: ["L"]}]}], save: [], skill: "x", traitTags: {toString: 1}, senses: [5, null], languageTags: ["constructor", "__proto__"], miscTags: [["AOE"]], savingThrowForced: [{}], conditionInflict: ["<b>"]};
	const tags = monsterTags(bad);
	for (const [group, words] of Object.entries(tags)) for (const w of words.filter(Boolean)) assert.equal(typeof w, "string", group);
	assert.deepEqual([tags.resist, tags.immune, tags.language.filter(Boolean), tags.condition], [[], ["fire"], [], []]);
	const rows = [["A", "TST", "1", "M", "beast", 1, ""], ["B", "TST", "1", "M", "beast", 1, ""]];
	const [a, b] = decodeMonsterList({monsters: rows, details: [["x", 5, null, 1, 2, 3, 4, 5, 6, 0, 1, 2, 99, "0"], 7], tags: ["constructor:x", "tag:demon", 5]});
	assert.deepEqual([a.tags, a.numbers.ac, a.numbers.passive], [{tag: ["demon"]}, null, 5]);
	assert.deepEqual(b.tags, {});
});

// --- Wild Shape: the filters of "my limits" -----------------------------------------------------------

test("the preset of a druid level is type beast, the CR up to the maximum and no forbidden movement", () => {
	assert.deepEqual(wildShapePreset(druidInfo(5)), {type: {beast: "in"}, cr: {to: 0.5}, move: {fly: "out"}});
	assert.deepEqual(wildShapePreset(druidInfo(2)).move, {fly: "out", swim: "out"});
	assert.equal(wildShapePreset(druidInfo(9)).move, undefined);
	assert.deepEqual(wildShapePreset({available: true, limit: null}), {type: {beast: "in"}}, "without a limits table only the type");
});

test("a limit that no monster reaches still filters by CR", () => {
	const only = decodeMonsterList({monsters: [["A", "TST", "5", "M", "beast", 1, ""]]});
	const preset = wildShapePreset(druidInfo(2));
	assert.deepEqual(preset.cr, {to: 0.125});
	assert.equal(rowMatches(monsterRow(only[0]), preset, {}, "and"), false);
});

test("the preset shows exactly the monsters without a form problem", () => {
	// The fixtures, a beast without CR (it counts as CR 0, as in formProblems) and a monster with a choice of types.
	const list = entries().concat(decodeMonsterList({monsters: [["Mock Spirit", "TST", null, "M", "beast", 5, ""], ["Mock Chosen", "TST", "0", "M", ["beast", "fey"], 5, ""], ["Mock Drake", "TST", "30", "H", "dragon", 5, "fs"]]}));
	for (const info of [druidInfo(2), druidInfo(5), druidInfo(9), {available: true, limit: null}]) {
		const preset = wildShapePreset(info);
		const shown = list.filter(m => rowMatches(monsterRow(m), preset, {}, "and")).map(m => m.name).sort();
		const fits = list.filter(m => !formProblems(m, info).length).map(m => m.name).sort();
		assert.deepEqual(shown, fits, `level ${info.classLevel ?? "without limits"}`);
	}
	const shownAt5 = list.filter(m => rowMatches(monsterRow(m), wildShapePreset(druidInfo(5)), {}, "and")).map(m => m.name).sort();
	assert.deepEqual(shownAt5, ["Mock Chosen", "Mock Crocodile", "Mock Rat", "Mock Spirit", "Mock Wolf"], "no raven (it flies), no bear (CR 1)");
});

// --- Familiars ------------------------------------------------------------------------------------------

/** Monsters as a homebrew file has them. Only some have the mark of 5etools. */
const FORMS = [
	{name: "Marked Owl", cr: "0", type: "beast", familiar: true},
	{name: "Plain Newt", cr: "0", type: "beast"},
	{name: "Marked Viper", cr: "1/8", type: "beast", familiar: true},
	{name: "Marked Imp", cr: "1", type: {type: "fiend", tags: ["devil"]}, familiar: true},
	{name: "Newt Swarm", cr: "0", type: {type: "beast", swarmSize: "T"}},
	{name: "Spell Beast", type: "beast"},
	{name: "Big Giant", cr: "8", type: "giant"},
].map(m => ({source: "HB", size: ["T"], hp: {average: 1}, speed: {walk: 30}, ...m}));
const familiars = (ruleset, features) => {
	const row = m => [m.name, m.source, m.cr ?? null, "T", m.type.type || m.type, 1, ""];
	const words = m => monsterTags(m).misc.filter(Boolean).map(w => `misc:${w}`);
	const tags = [...new Set(FORMS.flatMap(words))];
	const list = decodeMonsterList({monsters: FORMS.map(row), tags, details: FORMS.map(m => [...Array(9).fill(null), ...words(m).map(w => tags.indexOf(w))])});
	const forms = familiarForms(features);
	return list.filter(m => rowMatches(monsterRow(m, forms), familiarPreset(ruleset, forms), {}, "and")).map(m => m.name);
};

test("familiars of the 2014 rules are the marked monsters, and those of the 2024 rules each beast of CR 0", () => {
	assert.deepEqual(familiars("2014"), ["Marked Owl", "Marked Viper", "Marked Imp"]);
	assert.deepEqual(familiars("2024"), ["Marked Owl", "Plain Newt"], "no swarm, and no stat block of a spell without a CR");
});

test("the forms that a feature names for a familiar are in the list in both rules versions, also from homebrew", () => {
	const chain = {name: "Brew Chain", entries: ["You learn {@spell Find Familiar|XPHB}.", {type: "entries", entries: ["Choose {@creature Big Giant|HB|a giant} or {@creature imp}."]}]};
	assert.deepEqual([...familiarForms([chain])], ["big giant|hb", "imp|mm"]);
	for (const ruleset of ["2014", "2024"]) assert.deepEqual(familiars(ruleset, [chain]), ["Marked Owl", "Marked Viper", "Marked Imp", "Big Giant"]);
	for (const entries of [["You learn {@spell Find Familiar|XPHB}."], ["You look like a {@creature Marked Imp|HB}."], undefined]) {
		assert.deepEqual(familiars("2024", [{name: "Other", entries}]), familiars("2024"));
	}
});

test("two filter states are the same when they pick the same values, empty groups do not count", () => {
	const preset = {type: {beast: "in"}, move: {fly: "out"}};
	assert.equal(sameFilterState({move: {fly: "out"}, type: {beast: "in"}, size: {}}, preset), true);
	assert.equal(sameFilterState({type: {beast: "in"}}, preset), false);
	assert.equal(sameFilterState({type: {beast: "in"}, move: {fly: "in"}}, preset), false);
	assert.equal(sameFilterState({type: {beast: "in", fey: "in"}, move: {fly: "out"}}, preset), false);
	assert.equal(sameFilterState({}, {}), true);
});

test("the browser shows only monsters from the allowed sources", () => {
	const entries = [{k: "a|mm", source: "MM"}, {k: "b|xmm", source: "XMM"}, {k: "c|brew", source: "MyBrew"}];
	const keys = policy => allowedMonsters(entries, policy).map(m => m.k);
	assert.deepEqual(keys(null), ["a|mm", "b|xmm", "c|brew"]);
	assert.deepEqual(keys({mode: "all", list: ["MM"]}), ["a|mm", "b|xmm", "c|brew"]);
	assert.deepEqual(keys({mode: "whitelist", list: ["xmm", "mybrew"]}), ["b|xmm", "c|brew"]);
	assert.deepEqual(keys({mode: "blacklist", list: ["MM"]}), ["b|xmm", "c|brew"]);
	assert.deepEqual(keys({mode: "whitelist", list: []}), []);
});

test("the core sources of a new party have the Monster Manual of their rules year", () => {
	assert.ok(defaultCoreSources("2024").includes("XMM") && !defaultCoreSources("2024").includes("MM"));
	assert.ok(defaultCoreSources("2014").includes("MM") && !defaultCoreSources("2014").includes("XMM"));
});

