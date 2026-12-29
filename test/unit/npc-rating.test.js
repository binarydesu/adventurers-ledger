// A target challenge rating for an NPC: the averages of the monsters, the new values, and the texts that stay.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {averageAt, applyRating, ratingChanges, scaleDice} from "../../shared/npc/npc-rating.js";
import {saveDcs, textsWithNumbers} from "../../shared/npc/npc-numbers.js";
import {emptyNpc, npcFromStat, npcStat, parseNpc} from "../../shared/npc/npc.js";
import {averageHp} from "../../shared/npc/npc-values.js";
import {average} from "../../shared/npc/npc-attack.js";
import {parseDice} from "../../shared/dice.js";
import {monsterAverages} from "../../server/data/monster-averages.js";
import {npcForm, npcOf} from "../../client/src/lib/npc-form.js";

const {res} = await fixtureIndex();
const sources = [{id: "TST", edition: "2024", homebrew: null}, {id: "BREW", edition: "2024", homebrew: {brewId: "x"}}];
const row = (n, hp, ac, hit, damage, dc) => ({hp: [n, hp], ac: [n, ac], hit: [n, hit], damage: [n, damage], dc: [n, dc]});
/** Invented averages. Rating 10 has twice the values of rating 5. */
const table = {"1/2": row(9, 15, 12, 4, 5, 11), 1: row(9, 20, 12, 4, 6, 11), 5: row(6, 80, 10, 5, 12, 10), 10: row(6, 160, 20, 10, 24, 20), 20: row(2, 300, 22, 12, 40, 22), 21: row(2, 330, 24, 14, 44, 24)};
const averages = {2014: table, 2024: table};
const guard = parseNpc({
	name: "Guard", ruleset: "2024", from: {key: "x|tst", name: "X"}, cr: "5", size: ["M"], con: 14, ac: [{ac: 11, from: ["leather armor"]}, {ac: 9, condition: "when prone"}, {special: "as its owner"}],
	hp: {formula: "10d8"}, save: {dex: "+3"}, prof: {save: {dex: 1}}, own: [],
	action: [
		{name: "Cut", attack: {kind: "mw", toHit: 6, reach: 5, range: null, target: "", damage: [{dice: "1d8 + 3", type: "slashing"}, {dice: "2d6", type: "fire"}], extra: ["The target makes a {@dc 12} Strength saving throw or falls. It escapes with a {@dc 12} Strength check."]}},
		{name: "Net", attack: {kind: "rw", toHit: 5, reach: null, range: "20/60", target: "", damage: [], extra: []}},
	],
	trait: [{name: "Roar", entries: ["{@actSave wis} {@dc 6}, each creature in 30 feet. {@actSaveFail} 7 ({@damage 2d6}) psychic damage. It lasts 1 minute."]}, {name: "Walk", entries: ["It moves 10 feet."]}],
});
const change = (npc, cr, turn = {}) => {
	const {rows} = ratingChanges(npc, cr, averages);
	return applyRating(npc, cr, rows, new Set(rows.filter(r => turn[r.id] ?? r.checked).map(r => r.id)));
};
const shown = (npc, cr) => ratingChanges(npc, cr, averages).rows.map(r => [r.id, r.from, r.to, r.checked]);

test("the averages come from the monsters of the data, for each rules version", () => {
	const {tables} = JSON.parse(res.gameTables.json);
	assert.deepEqual(tables.monsterAverages["2024"], {17: {hp: [1, 256], ac: [1, 19]}});
	assert.deepEqual(tables.monsterAverages["2014"]["1/4"], {hp: [2, 9], ac: [2, 14], hit: [2, 4], damage: [2, 6.25]});
	const stat = (source, cr, hp, entries = []) => ({...npcStat(guard), source, cr, hp, actions: entries.map(x => ({name: "x", entries: [x]})), traits: []});
	const got = monsterAverages([
		stat("TST", "3", 40, ["{@atkr m} {@hit 5}, reach 5 ft. {@h}5 ({@damage 1d8 + 1}) Fire damage.", "{@atkr m} {@hit 7}, reach 5 ft. {@h}1 Fire damage."]),
		stat("TST", "3", 50, ["{@atk mw} {@hit 9} to hit, reach 5 ft., one target. {@h}9 fire damage. {@dc 15} Dexterity saving throw."]),
		stat("TST", "3", 60, ["{@actSave dex} {@dc 14}. {@actSaveFail} Down."]), stat("BREW", "3", 999), stat("TST", null, 999), stat("GONE", "3", 999),
	], sources);
	assert.deepEqual(got, {2014: {3: {hp: [1, 50], ac: [1, 11], hit: [1, 9], damage: [1, 9], dc: [1, 15]}}, 2024: {3: {hp: [2, 50], ac: [2, 11], hit: [1, 6], damage: [1, 3.25], dc: [1, 14]}}});
});

test("with fewer than 5 monsters, the next ratings count too", () => {
	assert.deepEqual(averageAt(table, "5", "hp"), {average: 80, ratings: ["5"]});
	assert.deepEqual(averageAt(table, "20", "hp"), {average: (6 * 160 + 2 * 300 + 2 * 330) / 10, ratings: ["10", "20", "21"]});
	assert.deepEqual(averageAt(table, "30", "ac").ratings, ["10", "20", "21"], "a rating without a monster");
	assert.deepEqual(averageAt(table, "0", "ac").ratings, ["1/2"]);
	assert.deepEqual(averageAt({1: {hp: [1, 7]}}, "9", "hp"), {average: 7, ratings: ["1"]}, "all that there are");
	assert.deepEqual([averageAt({}, "1", "hp"), averageAt(undefined, "1", "hp"), averageAt({1: {hp: [1, 7]}}, "1", "dc")], [null, null, null]);
	assert.deepEqual(ratingChanges(guard, "20", averages).thin, [{cr: "20", ratings: ["10", "20", "21"]}]);
	const few = {2024: {...table, 5: {...table[5], dc: [1, 10]}}};
	assert.deepEqual(ratingChanges(guard, "10", few).rows.filter(r => r.ratings.length).map(r => [r.kind, r.ratings]), [["dc", [{cr: "5", ratings: ["1", "5", "10"]}]], ["dc", [{cr: "5", ratings: ["1", "5", "10"]}]]]);
});

test("without monsters of the rules version there is no value", () => {
	for (const none of [undefined, {}, {2014: table, 2024: {}}]) assert.deepEqual(ratingChanges(guard, "10", none).rows, []);
});

test("the new values follow the ratio of both averages", () => {
	assert.deepEqual(shown(guard, "10"), [
		["hp", "65 (10d8 + 20)", "130 (20d8 + 40)", true],
		["ac", "11 (leather armor), 9 when prone, as its owner", "22 (leather armor), 18 when prone, as its owner", true],
		["hit.action.0", "+6", "+12", true],
		["damage.action.0", "7 (1d8 + 3) slashing + 7 (2d6) fire", "15 (2d8 + 6) slashing + 14 (4d6) fire", true],
		["hit.action.1", "+5", "+10", true],
		["dc.6", "6", "12", true], ["dc.12", "12", "24", true],
		["pb", "+3", "+4", true],
	]);
	const npc = change(guard, "10");
	assert.deepEqual([npc.cr, npc.hp, npc.pb, npc.save.dex, npc.own], ["10", {average: 130, formula: "20d8 + 40"}, 4, "+4", []]);
	// DC 6 becomes 12, and 12 becomes 24. The DC of the check and the damage of the save stay.
	assert.deepEqual(npc.trait[0].entries, ["{@actSave wis} {@dc 12}, each creature in 30 feet. {@actSaveFail} 7 ({@damage 2d6}) psychic damage. It lasts 1 minute."]);
	assert.deepEqual(npc.action[0].attack.extra, ["The target makes a {@dc 24} Strength saving throw or falls. It escapes with a {@dc 12} Strength check."]);
	const none = change(guard, "10", Object.fromEntries(shown(guard, "10").map(([id]) => [id, false])));
	assert.deepEqual(none, {...guard, cr: "10", own: ["pb"]}, "without a check mark, only the rating changes");
	assert.deepEqual(change({...guard, action: [{name: "Weak", attack: {...guard.action[1].attack, toHit: -1}}]}, "10").action[0].attack.toHit, 4, "a ratio says nothing about a value below zero");
});

test("an overwritten value has no check mark at the start, and the DM can take it", () => {
	const npc = parseNpc({...guard, hp: {average: 90, formula: "10d8 + 20"}, pb: 5, own: ["hp", "pb"]});
	assert.deepEqual(shown(npc, "10").filter(([id]) => ["hp", "pb"].includes(id)), [["hp", "90 (10d8 + 20)", "182 (28d8 + 56)", false], ["pb", "+5", "+4", false]]);
	const kept = change(npc, "10");
	assert.deepEqual([kept.hp, kept.pb, kept.own], [npc.hp, 5, ["pb", "hp"]]);
	const taken = change(npc, "10", {hp: true, pb: true});
	assert.deepEqual([taken.hp, taken.pb, taken.own], [{average: 182, formula: "28d8 + 56"}, 4, []]);
	const dice = parseNpc({...guard, hp: {formula: "10d10 + 5"}, own: ["hpDice"]});
	assert.deepEqual(change(dice, "10", {hp: true}).hp, {average: 120, formula: "20d10 + 10"});
	const words = parseNpc({...guard, hp: {average: 30, special: "as many as its owner"}, own: ["hpDice", "hp"]});
	assert.deepEqual([shown(words, "10")[0], change(words, "10", {hp: true}).hp], [["hp", "30 (as many as its owner)", "60 (as many as its owner)", false], {average: 60, special: "as many as its owner"}]);
});

test("dice keep their kind of die, and the average fits", () => {
	assert.deepEqual([["1d8 + 3", 15], ["2d6", 14], ["1d10 + 4", 2], ["5", 12], ["1", 0.2], ["1d4 - 1", 6], ["2d6 + 1d4 + 3", 25], ["4d6kh3", 30], ["1d8", 5000]].map(([dice, target]) => scaleDice(dice, target)),
		["2d8 + 6", "4d6", "1d10", "12", "1", "4d4 - 4", "4d6 + 2d4 + 6", "4d6kh3", "100d8"]);
	for (const dice of ["1d4", "1d6 + 2", "2d8 + 4", "1d12", "3d10 + 5"]) {
		const {faces} = parseDice(dice)[0];
		for (let target = faces; target < 90; target++) {
			const next = scaleDice(dice, target);
			assert.equal(parseDice(next)[0].faces, faces);
			assert.ok(Math.abs(average(next) - target) <= (dice.includes("+") ? 1 : (faces + 1) / 4 + 0.5), `${dice} for ${target}: ${next}`);
		}
	}
});

test("an NPC from an empty form gets the averages", () => {
	const empty = emptyNpc("2024");
	assert.deepEqual(shown(empty, "10"), [["hp", "4 (1d8)", "162 (36d8)", true], ["ac", "10", "20", true], ["hit", "–", "+10", undefined], ["damage", "–", "24", undefined], ["dc", "–", "20", undefined], ["pb", "+2", "+4", true]]);
	const npc = change(empty, "10");
	assert.deepEqual([npc.name, npc.cr, npc.hp.average, npc.ac, npc.pb], ["", "10", 162, [20], 4]);
	// Its values are its own from now on.
	assert.equal(ratingChanges(npc, "5", averages).blank, false);
	assert.deepEqual(shown(npc, "5").slice(0, 2), [["hp", "162 (36d8)", "81 (18d8)", true], ["ac", "20", "10", true]]);
	// The DM can choose the rating in the form first.
	assert.deepEqual(shown({...empty, cr: "5"}, "5")[0], ["hp", "4 (1d8)", "81 (18d8)", true]);
	const attack = {name: "Hit", attack: {kind: "mw", toHit: 2, reach: 5, range: null, target: "", damage: [{dice: "1d6", type: "fire"}, {dice: "1d6", type: "cold"}], extra: []}};
	assert.deepEqual(shown({...empty, action: [attack]}, "10").slice(2, 4), [["hit.action.0", "+2", "+10", true], ["damage.action.0", "3 (1d6) fire + 3 (1d6) cold", "10 (3d6) fire + 14 (4d6) cold", true]]);
	// A copy without a rating has nothing for a ratio.
	assert.equal(ratingChanges({...guard, cr: null}, "10", averages).blank, true);
	assert.equal(ratingChanges({...guard, cr: "0"}, "10", averages).blank, false);
});

test("another rating and back: the hit points are at most one hit die away, and all other values at most 1", () => {
	const imp = npcFromStat(res.monsterStats.find(m => m.name === "Mock Imp"), {ruleset: "2014"});
	const damage = x => x.attack.damage.map(d => average(d.dice));
	for (const start of [guard, parseNpc({...imp, cr: "5"})]) {
		for (const cr of ["10", "20", "21"]) {
			const back = change(change(start, cr), start.cr);
			const where = `${start.name} by ${cr}`;
			const die = averageHp(back.hp.formula) - start.hp.average;
			assert.ok(Math.abs(die) <= 6.5, `${where}: ${die} hit points`);
			assert.ok(Math.abs(npcStat(back).ac - npcStat(start).ac) <= 1, where);
			start.action.forEach((x, i) => {
				if (!x.attack) return;
				assert.ok(Math.abs(back.action[i].attack.toHit - x.attack.toHit) <= 1, where);
				damage(x).forEach((d, j) => assert.ok(Math.abs(damage(back.action[i])[j] - d) <= 1, `${where}: ${damage(back.action[i])} for ${damage(x)}`));
			});
			saveDcs(back.trait.map(x => x.entries)).forEach((dc, i) => assert.ok(Math.abs(dc - saveDcs(start.trait.map(x => x.entries))[i]) <= 1, where));
			assert.deepEqual([back.pb, back.save, back.own], [start.pb, start.save, start.own], where);
		}
	}
});

test("the numbers in free texts are listed, without distances and times", () => {
	assert.deepEqual(textsWithNumbers(guard), [
		{name: "Roar", text: "Wisdom Saving Throw: DC 6, each creature in 30 feet. Failure: 7 (2d6) psychic damage."},
		{name: "Cut", text: "The target makes a DC 12 Strength saving throw or falls. It escapes with a DC 12 Strength check."},
	]);
	assert.deepEqual(textsWithNumbers(guard, {skipSaveDcs: true}), [{name: "Roar", text: "Failure: 7 (2d6) psychic damage."}, {name: "Cut", text: "It escapes with a DC 12 Strength check."}]);
	const texts = list => textsWithNumbers({...guard, action: [], trait: list.map((x, i) => ({name: String(i), entries: [x]}))}).map(x => x.name);
	assert.deepEqual(texts(["A bonus of {@hit 5} to hit.", {type: "list", items: ["Fine.", {type: "item", name: "Aura", entries: ["It regains 10 hit points."]}]}, "Within 5 feet for 10 minutes, 3/Day.", "Its AC is 17.", "It has a +2 bonus.", "5 fire damage."]), ["0", "1", "3", "4", "5"]);
});

test("the form shows the new values and gives the same NPC", () => {
	for (const npc of [guard, emptyNpc("2014"), ...res.monsterStats.map(stat => npcFromStat(stat, {ruleset: "2014"}))]) {
		const start = npcForm(npc);
		const next = change(npc, "10");
		assert.deepEqual(npcOf(npcForm(next), npc, start), {npc: next, errors: next.name ? {} : {name: "The name is missing"}}, npc.name);
	}
});
