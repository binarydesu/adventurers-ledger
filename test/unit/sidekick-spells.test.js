// The spells of a sidekick: the role, the numbers of the class, the choice and the stat block.
import {test} from "node:test";
import assert from "node:assert/strict";
import {ValidationError} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {emptyNpc, npcMonster, npcStat, parseNpc} from "../../shared/npc/npc.js";
import {missingSpells, sidekickCasting} from "../../shared/npc/sidekick-data.js";
import {canChoose, changedValues, levelPlan, recommendedSpells, spellEntry, takeBack, takeSteps} from "../../shared/npc/sidekick.js";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {casterData, casterKey, sidekickData, sidekickKey} from "../fixtures/sidekick-fixtures.mjs";

const idx = createIndex(casterData("TSK"));
const cls = idx.classes.get(casterKey("TSK"));
const base = parseNpc({...emptyNpc("2014"), name: "Tib", int: 14, wis: 12});
const steps = (to, role = "Wet", npc = base) => takeSteps(npc, {idx, cls, to, answers: {levels: {1: {"0-0": [role]}}}});
const withSpells = (npc, spells) => parseNpc({...npc, sidekick: {...npc.sidekick, spells}});
const spell = (name, level, source = "TST") => ({name, source, level});

test("the table of the roles gives the choice, and the class gives the numbers", () => {
	const [role] = levelPlan(idx, cls, 1).decisions;
	assert.deepEqual([role.kind, role.from], ["role", ["Dry", "Wet"]]);
	assert.deepEqual(role.roles[1], {name: "Wet", ability: "wis", classes: ["wizard", "priest"], text: "Wizard and Priest, Wisdom", spells: ["mend wounds|tst", "chill|tst", "glimmer|tst", "no such spell|phb"]});
	const one = sidekickCasting(steps(1).npc);
	assert.deepEqual(one, {role: {name: "Wet", ability: "wis", classes: ["wizard", "priest"], title: "Spellcasting"}, cantrips: 1, spells: 1, slots: [2], dc: 11, toHit: 3, maxLevel: 1});
	const {cantrips, spells, slots, dc, toHit, maxLevel} = sidekickCasting(steps(5, "Dry").npc);
	assert.deepEqual([cantrips, spells, slots, dc, toHit, maxLevel], [2, 4, [4, 2], 13, 5, 2]);
	assert.equal(steps(1, "").missing, 1);
	assert.equal(sidekickCasting(steps(1, "").npc), null);
	assert.equal(sidekickCasting(base), null);
});

test("without a table that the app can read, the DM chooses the ability and gets all spells", () => {
	const other = createIndex(casterData("TSK", {table: false}));
	const [ask] = levelPlan(other, other.classes.get(casterKey("TSK")), 1).decisions;
	assert.deepEqual([ask.kind, ask.from], ["ability", ["int", "wis", "cha"]]);
	const {npc} = takeSteps(base, {idx: other, cls: other.classes.get(casterKey("TSK")), to: 1, answers: {levels: {1: {"0-0": ["cha"]}}}});
	const casting = sidekickCasting(npc);
	assert.deepEqual([casting.role, casting.dc], [{name: "", ability: "cha", classes: [], title: "Spellcasting"}, 10]);
	assert.ok(canChoose(casting, {name: "Any", level: 1, _classes: ["monk|x"]}));
});

test("the choice has the spells of the role up to the highest level with slots", async () => {
	const {spells} = (await fixtureIndex()).idx;
	const names = (to, role) => [...spells.values()].filter(s => canChoose(sidekickCasting(steps(to, role).npc), s)).map(s => `${s.name} ${s.level}`);
	const [dry, wet, five] = [names(1, "Dry"), names(1, "Wet"), names(5, "Dry")];
	assert.ok(dry.includes("Bolt 1") && dry.includes("Spark 0") && !dry.includes("Burst 2") && !dry.includes("Mend Wounds 1"));
	assert.ok(wet.includes("Bolt 1") && wet.includes("Mend Wounds 1"));
	assert.ok(five.includes("Burst 2") && !five.includes("Fireflies 3"));
	assert.deepEqual(spellEntry(spells.get("burst|tst")), spell("Burst", 2));
});

test("the app counts the missing spells and the ones that are too many", () => {
	const {npc} = steps(3);
	assert.deepEqual(missingSpells(npc), {cantrips: 2, spells: 3});
	assert.deepEqual(missingSpells(withSpells(npc, [spell("Spark", 0), spell("Chill", 0), spell("Glimmer", 0), spell("Bolt", 1)])), {cantrips: -1, spells: 2});
});

test("the stat block has the spells with links, the slots, the save DC and the attack bonus", () => {
	const npc = withSpells(steps(5).npc, [spell("Spark", 0), spell("Bolt", 1), spell("Leap", 1, "OTHER"), spell("Odd | One", 1)]);
	const casting = npcStat(npc).traits.at(-1);
	assert.equal(casting.name, "Spellcasting");
	assert.deepEqual(casting.entries, [
		"Wet. The spellcasting ability is Wisdom (spell save {@dc 12}, {@hit 4} to hit with spell attacks).",
		"Cantrips: {@spell Spark|TST}", "Level 1 (4 slots): {@spell Bolt|TST}, {@spell Leap|OTHER}, Odd | One", "Level 2 (2 slots)",
	]);
	assert.deepEqual(npcStat(npc).traits.map(x => x.name), ["Damp Words", "Spellcasting"], "the text about the choice is gone");
	assert.equal(npcMonster(npc).spellcasting[0].ability, "wis");
	assert.deepEqual(npcStat(parseNpc({...npc, wis: 20})).traits.at(-1).entries[0].match(/@\w+ \d+/g), ["@dc 16", "@hit 8"]);
	assert.equal("spellcasting" in npcMonster(base), false);
	assert.equal(npcStat(steps(1, "").npc).traits[0].name, "Spellcasting", "without a role, the text stays");
});

test("the bonus to all attack rolls counts for the spells too", () => {
	const both = createIndex({class: [{...casterData("TSK").class[0], classFeatures: [...casterData("TSK").class[0].classFeatures, "Way of Light|Lantern Bearer|TSK|1"]}], classFeature: [...casterData("TSK").classFeature, ...sidekickData("TSK").classFeature]});
	const {npc} = takeSteps(base, {idx: both, cls: both.classes.get(casterKey("TSK")), to: 1, answers: {levels: {1: {"0-0": ["Wet"], "1-1": ["Bright"]}}}});
	assert.deepEqual([sidekickCasting(npc).toHit, sidekickCasting(npc).dc], [5, 11]);
	assert.equal(levelPlan(createIndex(sidekickData("TSK")), createIndex(sidekickData("TSK")).classes.get(sidekickKey("TSK")), 1).cast, null);
});

test("ten steps as one, the way back, and the list of changes", () => {
	let now = base;
	for (let to = 1; to <= 5; to++) now = steps(to, "Wet", now).npc;
	assert.deepEqual(now, steps(5).npc);
	const spells = [spell("Spark", 0), spell("Bolt", 1)];
	const four = takeBack(withSpells(now, spells)).npc;
	assert.deepEqual(four, withSpells(steps(4).npc, spells), "the spells stay");
	assert.deepEqual(changedValues(four, withSpells(now, spells)).map(({id, from, to}) => [id, from, to]), [["hp", [24, "5d8"], [29, "6d8"]], ["pb", 2, 3], ["dc", 11, 12], ["toHit", 3, 4], ["spells", 3, 4], ["slots", [3], [4, 2]]]);
});

test("the check takes no wrong role, numbers or spells", () => {
	const {npc} = steps(2);
	const level = npc.sidekick.levels[0];
	const change = part => parseNpc({...npc, sidekick: {...npc.sidekick, ...part}});
	assert.deepEqual(change({}), npc);
	for (const part of [{spells: ["Bolt"]}, {spells: [{name: "Bolt", source: "TST", level: 10}]}, {spells: [{name: "", source: "TST", level: 1}]}, {spells: Array(41).fill(spell("Bolt", 1))}, {levels: [{...level, role: {name: "x", ability: "toString", title: "x"}}]}, {levels: [{...level, cast: {slots: [-1]}}]}, {levels: [{...level, cast: 5}]}]) assert.throws(() => change(part), ValidationError, JSON.stringify(part));
});

test("a new role brings the spells that the class recommends, as many as the level allows", () => {
	const book = (source, edition) => ({id: source, edition});
	const data = (spells, sources = [book("TST", "2014"), book("NEW", "2024")]) => createIndex({...casterData("TSK"), sources, spell: spells});
	const old = [spell("Mend Wounds", 1), spell("Chill", 0), spell("Glimmer", 0)];
	const make = (at, to, npc = base) => takeSteps(npc, {idx: at, cls: at.classes.get(casterKey("TSK")), to, answers: {levels: {1: {"0-0": ["Wet"]}}}}).npc;
	const one = make(data(old), 1);
	assert.deepEqual(one.sidekick.spells, [spell("Mend Wounds", 1), spell("Chill", 0)], "one cantrip at level 1, and no spell that the data does not have");
	assert.deepEqual(recommendedSpells(data(old), one), []);
	assert.deepEqual(make(data(old), 3).sidekick.spells, make(data(old), 3, one).sidekick.spells);
	assert.deepEqual(recommendedSpells(data(old), make(data(old), 3)), [spell("Glimmer", 0)], "a higher level has room for one more");
	assert.deepEqual(recommendedSpells(data(old), withSpells(one, [spell("Other", 0)])), [spell("Mend Wounds", 1)], "the choice of the DM stays");
	// The 2024 rules take the print of a 2024 book, and the old spell when there is none.
	const both = data([...old, spell("Chill", 0, "NEW")]);
	const modern = parseNpc({...emptyNpc("2024"), name: "Tib"});
	assert.deepEqual(make(both, 1, modern).sidekick.spells.map(s => `${s.name} ${s.source}`), ["Mend Wounds TST", "Chill NEW"]);
	assert.deepEqual(make(both, 1).sidekick.spells, old.slice(0, 2));
	assert.deepEqual(make(data([spell("Chill", 0, "NEW")]), 1).sidekick.spells, [spell("Chill", 0, "NEW")], "the only print");
	assert.deepEqual(recommendedSpells(createIndex({}), one), [], "without the class");
});
