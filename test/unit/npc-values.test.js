// The values of an NPC that the app computes, and the ones that the DM has overwritten.
import {test} from "node:test";
import assert from "node:assert/strict";
import {buildMonsterStat} from "../../shared/monster-stat.js";
import {emptyNpc, npcFromStat, npcStat, parseNpc} from "../../shared/npc/npc.js";
import {averageHp, computedValue, hitDice, hitDiceCount} from "../../shared/npc/npc-values.js";

const change = (npc, part) => parseNpc({...npc, ...part});
const guard = change(emptyNpc("2014"), {
	name: "Guard", cr: "1", dex: 14, con: 14, wis: 12, hp: {formula: "3d8"},
	prof: {save: {dex: 1}, skill: {stealth: 2, perception: 1}}, skill: {stealth: "+0", perception: "+0"},
});
const values = npc => [npc.pb, npc.save, npc.skill, npc.initiative, npc.passive, npc.hp];

test("an NPC from an empty form needs only a name, and every value works", () => {
	assert.throws(() => parseNpc(emptyNpc("2024")), /name is missing/);
	const npc = change(emptyNpc("2014"), {name: "Mira"});
	assert.deepEqual(values(npc), [2, {}, {}, 0, 10, {average: 4, formula: "1d8"}]);
	assert.deepEqual([npc.ruleset, npc.own, npc.from], ["2014", [], null]);
	const stat = npcStat(npc);
	assert.deepEqual([stat.size, stat.type, stat.cr, stat.ac, stat.speedText, stat.initiative], ["Medium", "humanoid", "0", 10, "30 ft.", 0]);
});

test("the values follow the scores and the challenge rating", () => {
	assert.deepEqual(values(guard), [2, {dex: "+4"}, {stealth: "+6", perception: "+3"}, 2, 13, {average: 19, formula: "3d8 + 6"}]);
	const strong = change(guard, {cr: "9", dex: 7, con: 9, wis: 20, size: ["H"]});
	assert.deepEqual(values(strong), [4, {dex: "+2"}, {stealth: "+6", perception: "+9"}, -2, 19, {average: 16, formula: "3d12 - 3"}]);
	assert.deepEqual(values(change(guard, {prof: {}, skill: {}, wis: 8})).slice(1), [{}, {}, 2, 9, {average: 19, formula: "3d8 + 6"}]);
	assert.deepEqual(change(guard, {hp: {formula: "10d6"}}).hp, {average: 65, formula: "10d8 + 20"}, "only the number of the dice counts");
});

test("an overwritten value stays, and goes back when the DM takes it back", () => {
	const mine = change(guard, {own: ["save.dex", "skill.stealth", "passive", "hp"], save: {dex: "+9"}, skill: {...guard.skill, stealth: "+1"}, passive: 20, hp: {...guard.hp, average: 30}});
	const later = change(mine, {dex: 18, con: 10, cr: "20"});
	assert.deepEqual(values(later), [6, {dex: "+9"}, {stealth: "+1", perception: "+7"}, 4, 20, {average: 30, formula: "3d8"}]);
	assert.deepEqual(later.own, ["save.dex", "skill.stealth", "passive", "hp"]);
	const back = change(later, {own: ["hp"]});
	assert.deepEqual(values(back), [6, {dex: "+10"}, {stealth: "+16", perception: "+7"}, 4, 17, {average: 30, formula: "3d8"}], "the proficiency and the expertise are still there");

	// A value that others follow: the proficiency bonus, Perception and the hit dice.
	const lead = change(guard, {own: ["pb", "skill.perception", "hpDice"], pb: 5, skill: {...guard.skill, perception: "+2 plus PB"}, hp: {formula: "2d10 + 1d4 + 5"}});
	assert.deepEqual(values(lead), [5, {dex: "+7"}, {stealth: "+12", perception: "+2 plus PB"}, 2, 12, {average: 18, formula: "2d10 + 1d4 + 5"}]);
	assert.deepEqual(change(guard, {own: ["hpDice"], hp: {special: "as many as its owner"}}).hp, {average: null, special: "as many as its owner"});
	assert.deepEqual(change(guard, {own: ["save.wis"], save: {wis: "+7"}}).save, {dex: "+4", wis: "+7"}, "also a save without proficiency");
	assert.equal(change(guard, {own: ["passive"], passive: null}).passive, null);
});

test("a copy of a monster keeps the values of the book, and only the other ones count as overwritten", () => {
	const raw = {
		name: "Odd", source: "HB", size: ["S", "M"], type: "humanoid", cr: "5", ac: [12], hp: {average: 40, formula: "6d8+6"}, str: 10, dex: 16, con: 12, int: 10, wis: 10, cha: 10,
		save: {dex: "+6", con: "+5"}, skill: {stealth: "+9", athletics: "+3", arcana: "+2", "old lore": "+8"}, passive: 10, initiative: {proficiency: 1},
	};
	const npc = npcFromStat(buildMonsterStat(raw, "odd|hb"), {ruleset: "2024"});
	assert.deepEqual(values(npc), [3, {dex: "+6", con: "+5"}, raw.skill, 6, 10, {average: 40, formula: "6d8 + 6"}]);
	assert.deepEqual(npc.own, ["save.con", "skill.arcana", "skill.old lore", "hp"]);
	assert.deepEqual(npc.prof, {save: {dex: 1, con: 1}, skill: {stealth: 2, athletics: 1, arcana: 1}, initiative: 1});
	const quick = change(npc, {dex: 20});
	assert.deepEqual(values(quick), [3, {dex: "+8", con: "+5"}, {...raw.skill, stealth: "+11"}, 8, 10, npc.hp]);
});

test("an NPC from before the computed values keeps all of them", () => {
	const {pb: _pb, prof: _prof, own: _own, initiative: _initiative, ...old} = {...guard, save: {dex: "+4", int: "+5"}, passive: null};
	const npc = parseNpc(old);
	assert.deepEqual([npc.save, npc.skill, npc.passive, npc.hp, npc.own], [old.save, old.skill, null, old.hp, ["save.int", "passive"]]);
	assert.deepEqual([npc.pb, npc.initiative, npc.prof.skill], [2, 2, {stealth: 2, perception: 1}]);
	assert.equal(npcStat(old).initiative, 2, "its stat block works before the next save too");
	assert.deepEqual(parseNpc(JSON.parse(JSON.stringify(npc))), npc);
});

test("the stored fields have a check", () => {
	assert.throws(() => change(guard, {pb: "+2"}), /proficiency bonus must be a whole number/);
	assert.throws(() => change(guard, {initiative: 100}), /initiative must be/);
	const npc = change(guard, {own: ["toString", "save.toString", "skill.constructor", "save.str", "pb", 7, null, "skill.stealth"], pb: null, prof: {save: {dex: 9, luck: 1}, skill: {stealth: 5, arcana: 2, constructor: 1}}});
	assert.deepEqual([npc.own, npc.prof, npc.pb], [["skill.stealth"], {save: {dex: 1}, skill: {stealth: 1, perception: 1}, initiative: 0}, 2]);
	for (const prof of [null, [], "x", {save: null, skill: 1, initiative: 3}, {save: ["dex"]}]) assert.deepEqual(change(guard, {prof}).prof, {save: {}, skill: {stealth: 1, perception: 1}, initiative: 0});
	assert.deepEqual(change(guard, {hp: {formula: "999999999d99999"}}).hp, {average: 6493, formula: "999d8 + 1998"});
	assert.ok(!["pb", "prof", "own"].some(k => k in npcStat(guard)));
});

test("the text of the hit dice", () => {
	assert.deepEqual(["3d8 + 3", "12", "", null, "0d8", "as its owner", "2d6−4"].map(hitDiceCount), [3, null, null, null, null, null, 2]);
	assert.deepEqual(["3d8 + 3", "1d4 - 5", "2d6 + 1d4", "7", "1d8 +"].map(averageHp), [16, 1, 9, null, null]);
	assert.deepEqual([hitDice(2, {size: [], con: 10}), hitDice(4, {size: ["M", "T"], con: 7})], ["2d8", "4d8 - 8"]);
	assert.equal(computedValue(guard, "save.str"), "+0");
});
