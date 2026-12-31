// What the source list of a party switches off, and that the notice names all of it. All data are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {blockedParts} from "../../shared/engine/blocked-parts.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {keeperCase} from "../helpers/keeper.mjs";

const CORE = {mode: "whitelist", list: ["TST", "HB", "PHB", "XPHB", "XDMG"]};
const RULESETS = ["2014", "2024"];

/** New parts for the class "Keeper" from the book NEW, and a background with a feature. */
function addNewBook (data) {
	const ofKeeper = {className: "Keeper", classSource: "HB"};
	data.subclass.push({name: "Ash", shortName: "Ash", source: "NEW", ...ofKeeper, subclassFeatures: []});
	data.feat.push({name: "Lucky Star", source: "NEW", category: "O", entries: ["You are lucky."]});
	data.spell.push({...data.spell[0], name: "Spark", source: "NEW"});
	data.background.push(
		{name: "Star Child", source: "NEW", entries: [{type: "entries", name: "Feature: Child of Stars", entries: ["You know the stars."], data: {isFeature: true}}]},
		{name: "Own Background", source: "PHB", _custom: true, entries: ["Build your own."]},
	);
	data.classFeature.push({name: "New Watch", source: "NEW", ...ofKeeper, level: 1, isClassFeatureVariant: true, entries: ["You watch."]});
	data.class.find(({name}) => name === "Keeper").classFeatures.push("New Watch|Keeper|HB|1|NEW");
}
const caseOf = (char, ruleset = "2024") => keeperCase({ruleset, change: addNewBook, char: {subclasses: {"keeper|hb": "keeper|hb|ash|new"}, ...char}});
/** The names of the blocked parts. */
function blocked (char, policy = CORE, ruleset = "2024") {
	const own = caseOf(char, ruleset);
	return blockedParts(own.char, own.idx, policy);
}
const CHOSEN = {pools: {"extra:feats": ["lucky star|new"]}};

test("the notice names what the source list switches off, each part once, in both rules", () => {
	for (const ruleset of RULESETS) {
		const parts = [{name: "Ash", source: "NEW"}, {name: "Lucky Star", source: "NEW"}];
		assert.deepEqual(blocked(CHOSEN, CORE, ruleset), parts, ruleset);
		assert.deepEqual(blocked(CHOSEN, {mode: "blacklist", list: ["new"]}, ruleset), parts, ruleset);
		assert.deepEqual(blocked({subclasses: {}}, CORE, ruleset), [], ruleset);
	}
});

test("there is nothing to name without a list, and for a class that the character does not have", () => {
	assert.deepEqual(blocked(CHOSEN, {mode: "all"}), []);
	assert.deepEqual(blocked(CHOSEN, null), []);
	assert.deepEqual(blocked({subclasses: {"fighter|tst": "keeper|hb|ash|new"}}), []);
});

test("2014: the notice names the feature of an own background, and the sheet does not have it", () => {
	const own = {subclasses: {}, background: {key: "own background|phb"}, choices: {"bg:featureFrom": "star child|new"}};
	const {char, idx} = caseOf(own, "2014");
	const hasFeature = policy => evaluate(char, idx, {sourcePolicy: policy}).features.some(({name}) => name === "Child of Stars");
	assert.deepEqual([hasFeature({mode: "all"}), hasFeature(CORE)], [true, false]);
	assert.deepEqual(blockedParts(char, idx, CORE), [{name: "Child of Stars", source: "NEW"}]);
	assert.deepEqual(blocked(own, CORE, "2024"), [], "the 2024 rules have no such feature");
});

test("the notice names an optional feature of the class, in both rules", () => {
	for (const ruleset of RULESETS) {
		const used = {subclasses: {}, choices: {"L1:ocf:new-watch": 1}};
		assert.deepEqual(blocked(used, CORE, ruleset), [{name: "New Watch", source: "NEW"}], ruleset);
		assert.deepEqual(blocked({...used, choices: {"L1:ocf:new-watch": 0}}, CORE, ruleset), [], ruleset);
	}
});
