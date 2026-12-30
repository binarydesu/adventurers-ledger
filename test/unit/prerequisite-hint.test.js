// The warning about a feat prerequisite says when only an item makes the score high enough.
import test from "node:test";
import assert from "node:assert/strict";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {t} from "../../client/src/i18n/index.js";
import {fixtureIndex} from "../helpers/helpers.mjs";

const {idx} = await fixtureIndex();
const own = {...idx, classes: new Map(idx.classes), feats: new Map(idx.feats), items: new Map(idx.items)};
own.feats.set("needs might|tst", {name: "Needs Might", source: "TST", category: "G", prerequisite: [{ability: [{str: 13}]}], entries: []});
own.feats.set("needs level|tst", {name: "Needs Level", source: "TST", category: "G", prerequisite: [{level: 9, ability: [{str: 13}]}], entries: []});
own.feats.set("might|tst", {name: "Might", source: "TST", category: "G", ability: [{str: 1}], entries: []});
own.items.set("read tome|hb", {name: "Read Tome", source: "HB", rarity: "rare", ability: {str: 2}, entries: []});
own.classes.set("trainee|tst", {name: "Trainee", source: "TST", hd: {number: 1, faces: 8}, proficiency: ["str", "con"], classFeatures: [], featProgression: [{name: "Gift", category: ["G"], progression: {4: 1, 8: 2}}]});

const [L4, L8] = ["L4:fp:gift:0", "L8:fp:gift:0"];
const TOME = {id: "t", ref: "read tome|hb", qty: 1, equipped: true, attuned: false};
const hero = (str, {choices = {}, ...more} = {}) => ({
	...newCharacter({ruleset: "2024", name: "P"}), abilities: {method: "manual", base: {str, dex: 10, con: 10, int: 10, wis: 10, cha: 10}},
	levels: Array.from({length: 8}, () => ({class: "trainee|tst", hp: null})), choices: {[L4]: "needs might|tst", ...choices}, ...more,
});
const warned = char => evaluate(char, own).warnings.filter(w => w.key === "warn.featPrereq").map(w => w.params);
const MIGHT = {feat: "Needs Might", needs: "Str 13"};
const [PLAIN, HINT] = [[MIGHT], [{...MIGHT, item: true}]];

test("the warning has the hint when the character has the score only with an item", () => {
	const char = hero(12, {inventory: [TOME]});
	assert.equal(evaluate(char, own).sheet.scores.str, 14);
	assert.deepEqual(warned(char), HINT);
});

test("without the item, or with an item that is not active or not enough, there is no hint", () => {
	assert.deepEqual(warned(hero(12)), PLAIN);
	assert.deepEqual(warned(hero(12, {inventory: [{...TOME, equipped: false}]})), PLAIN);
	assert.deepEqual(warned(hero(10, {inventory: [TOME]})), PLAIN);
});

test("a later increase and an active effect give no hint", () => {
	assert.deepEqual(warned(hero(12, {choices: {[L8]: "might|tst"}})), PLAIN);
	assert.deepEqual(warned(hero(10, {choices: {[L8]: "might|tst"}, inventory: [TOME]})), PLAIN, "13 only with the later increase");
	const boost = hero(12, {effects: [{id: "e", name: "Boost", changes: [{target: "ability.str", value: 4}]}]});
	boost.state = {...boost.state, activeEffects: ["e"]};
	assert.deepEqual(warned(boost), PLAIN);
});

test("no hint when something else is missing too", () => {
	assert.deepEqual(warned(hero(12, {choices: {[L4]: "needs level|tst"}, inventory: [TOME]})), [{feat: "Needs Level", needs: "Level 9, Str 13"}]);
});

test("a custom modifier for the ability ends the warning", () => {
	assert.deepEqual(warned(hero(12, {customModifiers: [{id: "m", target: "ability.str", value: 2}]})), []);
});

test("the text of the hint says what to do", () => {
	assert.equal(t("warn.featPrereq", MIGHT), "Prerequisites for Needs Might are not met: Str 13.");
	const text = t("warn.featPrereq.item", {...MIGHT, item: true});
	for (const part of [/^Prerequisites for Needs Might are not met: Str 13\./, /Items do not count/, /custom modifier/, /twice/]) assert.match(text, part);
});
