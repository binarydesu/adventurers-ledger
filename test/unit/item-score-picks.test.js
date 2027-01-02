// Ability scores that an item changes by its text or by a choice of the player. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {scorePicksOf, scoresInText, withPickedScores} from "../../shared/engine/item-score-picks.js";
import {chosenIncrease, scoreIncreases} from "../../shared/engine/score-texts.js";
import {setMode} from "../../shared/engine/modes.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {keeperCase} from "../helpers/keeper.mjs";

const RULESETS = ["2014", "2024"];
const CHOOSE = {choose: [{from: ["int", "wis"], count: 1, amount: 2}]};
const BOOK = ["After you read the book, one ability score of your choice increases by 2, to a maximum of 24. Another ability score of your choice decreases by 2, to a minimum of 3."];

test("the text of an item in use gives a score, a drink or a card does not", () => {
	const of = text => scoresInText({entries: [text]});
	assert.deepEqual(of("While wearing this cloak, your Constitution score increases by 2, to a maximum of 20, and you hum."), {con: 2});
	assert.deepEqual(of("When attuned to this ring, your Charisma score increases by 2."), {cha: 2});
	assert.equal(of("Your Strength score increases by 2, to a maximum of 22."), null);
	assert.equal(of("While wearing this cloak, your Strength score increases by 2 until dawn."), null);
	assert.equal(of("When you drink this potion, your Strength score increases by 2."), null);
	assert.equal(scoresInText({ability: {str: 1}, entries: ["While wearing this cloak, your Strength score increases by 2."]}), null);
});

test("the player picks the score of an item on the sheet", () => {
	for (const ruleset of RULESETS) {
		const given = keeperCase({
			ruleset, change: data => data.item.push({name: "Oak Book", source: "HB", rarity: "rare", ability: CHOOSE, entries: BOOK}),
			char: {inventory: [{id: "b", ref: "oak book|hb", qty: 1, equipped: true, attuned: true}]},
		});
		const scores = state => evaluate({...given.char, state}, given.idx).sheet;
		const before = scores({});
		assert.deepEqual(before.modes.map(({name, value}) => [name, value]), [["Oak Book: increase", null], ["Oak Book: decrease", null]]);
		const state = {};
		for (const [{id}, value] of [[before.modes[0], "int"], [before.modes[1], "wis"]]) setMode(state, id, value);
		const after = scores(state);
		assert.equal(after.scores.int, before.scores.int + 2, ruleset);
		assert.equal(after.scores.wis, before.scores.wis - 2, ruleset);
		assert.deepEqual(after.modes[1].options.map(({value}) => value), ["wis"], "another score");
	}
});

test("a high number is the new score, and bad data gives no choice", () => {
	const entry = {id: "r"};
	const robe = {name: "Robe", ability: {choose: [{from: ["int", "cha"], count: 1, amount: 22}]}, entries: []};
	const picks = scorePicksOf({entry, item: robe}, {modes: {"item:r:increase": "cha"}});
	assert.deepEqual(withPickedScores(robe, picks).ability, {static: {cha: 22}});
	for (const ability of [null, {choose: "x"}, {choose: [{from: ["luck"], amount: 2}]}, {choose: [{from: ["str"]}]}, {choose: [{from: ["str"], count: 2, amount: 1}]}]) {
		assert.deepEqual(scorePicksOf({entry, item: {...robe, ability}}, {}), []);
	}
});

test("a feature with lists and blocks of benefits gives its scores", () => {
	const list = text => ["You have the following features:", {type: "list", items: [text]}];
	const gives = (entries, amounts, max) => assert.deepEqual(scoreIncreases({entries}), [{amounts, max}]);
	gives(list("Your Strength score increases by 2 points to a maximum of 20."), {str: 2}, 20);
	gives(list("Your Strength score increases by 2. Your Strength score cannot exceed 20 with this feature."), {str: 2}, 20);
	gives(list("Your Strength and Dexterity scores increase by 1. Neither score can exceed 19 with this feature."), {str: 1, dex: 1}, 19);
	const block = text => ["You gain the following benefits.", {type: "entries", entries: [{type: "entries", name: "Oak", entries: [text]}]}];
	gives(block("Your Strength and Constitution scores increase by 2, to a maximum of 23."), {str: 2, con: 2}, 23);
	assert.deepEqual(chosenIncrease({entries: block("Choose Strength or Dexterity. Your Wisdom and the chosen ability score increase by 2, to a maximum of 23.")}), [
		{wis: 2, max: 23, choose: {from: ["str", "dex"], amount: 2}},
	]);
	assert.equal(chosenIncrease({entries: block("Your Wisdom and the chosen ability score increase by 2, to a maximum of 23.")}), null);
});
