// Counters of species traits, feats and optional features whose uses are only in the text. The texts are invented, and
// only their form counts.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";

const RULESETS = ["2014", "2024"];
const LONG = "and you regain all expended uses when you finish a {@variantrule Long Rest|XPHB}.";
const ONCE = "Once you use this trait, you can't use it again until you finish a short or long rest.";
const OFTEN = `You can use this trait a number of times equal to your proficiency bonus, ${LONG}`;

let json;
before(async () => {
	json = (await fixtureIndex()).res.json;
});

const named = (name, ...entries) => ({type: "entries", name, entries});

/** The sheet of a character at level 5, so with a proficiency bonus of 3. `traits`, `feats` and `options` are entries of the data. */
function sheetWith ({ruleset = "2024", traits = [], species = {}, feats = [], options = []}) {
	const data = JSON.parse(json);
	const cls = {name: "Tester", source: "HB", hd: {number: 1, faces: 8}, proficiency: ["wis", "cha"], startingProficiencies: {}, classFeatures: []};
	data.class.push(cls);
	data.race.push({name: "Newt", source: "HB", size: ["M"], speed: 30, entries: traits, ...species});
	data.feat.push(...feats.map(feat => ({source: "HB", category: "O", ...feat})));
	data.optionalfeature.push(...options.map(option => ({source: "HB", featureType: ["EI"], ...option})));
	const keysOf = list => list.map(({name}) => `${name}|hb`.toLowerCase());
	return evaluate({
		...newCharacter({ruleset}),
		species: {key: "newt|hb"},
		levels: Array.from({length: 5}, () => ({class: "tester|hb", hp: null})),
		pools: {"extra:feats": keysOf(feats), "extra:options": keysOf(options)},
	}, createIndex(data)).sheet;
}
const counters = parts => sheetWith(parts).resources.map(r => `${r.name} ${r.max}/${r.recharge}`);

test("a trait with its uses in the text has a counter, in both rules versions", () => {
	for (const ruleset of RULESETS) {
		const {resources, actions} = sheetWith({ruleset, traits: [named("Bubble", "As an action, you make a bubble.", OFTEN), named("Slime", ONCE), named("Tail", "You have a tail.")]});
		assert.deepEqual(resources.map(({id, max, recharge}) => [id, max, recharge]), [["res:bubble:species", 3, "long"], ["res:slime:species", 1, "short"]]);
		assert.deepEqual(actions.rows.find(row => row.name === "Bubble").uses, ["res:bubble:species"], "the row of the action spends from it");
	}
});

test("a feat and an optional feature with uses in the text have a counter", () => {
	for (const ruleset of RULESETS) {
		const feats = [{name: "Bright Mind", entries: [{type: "list", items: [named("Flash", "You flash.", OFTEN.replace("trait", "benefit")), named("Glow", "You glow.")]}]}];
		const options = [{name: "Fog Rune", entries: ["You make fog.", ONCE.replace("use this trait", "invoke this rune").replace("use it", "do so")]}];
		assert.deepEqual(counters({ruleset, feats, options}).sort(), ["Bright Mind: Flash 3/long", "Fog Rune 1/short"]);
	}
});

test("a limit for \"this feat\" is no limit for the part in which it stands", () => {
	const feats = [{name: "Strong Arm", entries: [named("Push", "You push."), named("Pull", "You pull.", OFTEN.replace("trait", "feat"))]}];
	assert.deepEqual(counters({feats}), ["Strong Arm 3/long"]);
});

test("a trait whose name is a part of another name keeps its own uses", () => {
	const both = [named("Bubble", OFTEN), named("Hot Bubble", "Once you use your Hot Bubble, you can't do so again until you finish a long rest.")];
	assert.deepEqual(counters({traits: both}), ["Bubble 3/long", "Hot Bubble 1/long"]);
});

test("a trait and a feat with one name have the uses of their own text", () => {
	assert.deepEqual(counters({traits: [named("Bubble", OFTEN)], feats: [{name: "Bubble", entries: [ONCE]}]}).sort(), ["Bubble 1/short", "Bubble 3/long"]);
});

test("homebrew writes the number and the rest in another order", () => {
	const usesOf = (text) => {
		const [old, current] = RULESETS.map(ruleset => counters({ruleset, traits: [named("Bubble", text)]})[0]?.replace("Bubble ", ""));
		assert.equal(old, current, "the text counts the same in both rules versions");
		return current;
	};
	assert.equal(usesOf("You can use this trait a number of times per Long Rest equal to your proficiency bonus."), "3/long");
	assert.equal(usesOf("You can do so a number of times per Short or Long Rest equal to your proficiency bonus."), "3/short");
	assert.equal(usesOf("You can use this trait a number of times equal to your proficiency bonus, regaining all expended uses upon finishing a long rest."), "3/long");
	assert.equal(usesOf("After you use this trait, you can't use it again until you complete a short or long rest."), "1/short");
	assert.equal(usesOf("You can use this trait a number of times equal to your proficiency bonus, regaining all expended uses when you finish a long rest, and you can use it no more than once per turn."), "3/long");
	assert.equal(usesOf("You can use this trait a number of times equal to your proficiency bonus but only once per turn, and regain all expended uses when you finish a long rest."), "3/long");
	assert.equal(usesOf("Once you use this trait, you cannot do so again until you take a short or long rest."), "1/short");
	assert.equal(usesOf("You must complete a long rest before using this trait again."), "1/long");
	assert.equal(usesOf("You can shout in this way once, and you regain the ability to do so when you finish a short or long rest."), "1/short");
	assert.equal(usesOf(`You can spend one Hit Point Die to shout, and you regain hit points. ${ONCE}`), "1/short", "Hit Dice are no uses of another feature");
	assert.equal(usesOf(`You can expend a superiority die to shout. ${ONCE}`), "1/short", "the die is a cost, and the limit counts too");
	assert.equal(usesOf("You can use this trait once per long rest."), "1/long");
	assert.equal(usesOf("You can use this trait twice per short or long rest."), "2/short");
	assert.equal(usesOf("You can use this trait a number of times per Long Rest equal to half your proficiency bonus."), undefined, "an unknown number gives no counter");
	assert.equal(usesOf("You can use one of these traits once per long rest."), undefined, "the limit is for several things");
});

test("a free spell of a trait or a feat with uses in the data has one counter", () => {
	const [spell] = JSON.parse(json).spell;
	const text = `You can cast {@spell ${spell.name}|${spell.source}} with this trait. Once you cast it, you can't do so again until you finish a long rest.`;
	const additionalSpells = [{innate: {_: {daily: {1: [`${spell.name}|${spell.source}`.toLowerCase()]}}}}];
	assert.deepEqual(counters({traits: [named("Magic", text)], species: {additionalSpells}}), [`${spell.name} 1/long`]);
	assert.deepEqual(counters({feats: [{name: "Magic", entries: [text], additionalSpells}]}), [`${spell.name} 1/long`]);
	assert.deepEqual(counters({traits: [named("Magic", text)]}), ["Magic 1/long"], "the data has no uses");
	assert.deepEqual(counters({traits: [named("Magic", text)], feats: [{name: "Lore", entries: [], additionalSpells}]}).sort(), ["Magic 1/long", `${spell.name} 1/long`].sort(), "the free spell of another feature");
});

test("a feature can give each option of a kind another use", () => {
	const once = "Once you invoke this sign, you can't do so again until you finish a short or long rest.";
	const more = "You can invoke each sign you know from your Sign Maker feature twice, rather than once, and you regain all expended uses when you finish a short or long rest.";
	for (const ruleset of RULESETS) {
		const options = [{name: "Sun Sign", entries: [once]}, {name: "Moon Sign", entries: [once]}, {name: "Lamp", entries: [once]}];
		assert.deepEqual(counters({ruleset, options}), ["Sun Sign 1/short", "Moon Sign 1/short", "Lamp 1/short"]);
		assert.deepEqual(counters({ruleset, options, traits: [named("Sign Master", more)]}), ["Sun Sign 2/short", "Moon Sign 2/short", "Lamp 1/short"]);
	}
});
