// A player's own counter with the name of a counter of the rules: the sheet shows one counter.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {restCounters, spentUses} from "../../shared/engine/counters.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";

const NAME = "Psionic Energy Dice";
let idx;
test("load the data", async () => {
	const {dir} = await fixtureIndex();
	const feature = {name: "Psionic Power", source: "HB", className: "Fighter", classSource: "HB", level: 1, entries: ["You have a power. You can expend a Psionic Energy Die."]};
	const data = {_meta: {sources: [{json: "HB"}], edition: "one"}, classFeature: [feature], class: [{name: "Fighter", source: "HB", hd: {number: 1, faces: 10}, classFeatures: ["Psionic Power|Fighter|HB|1"]}]};
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [{id: "b1", name: "Brew", data}], () => {})).json));
});

/** A character as it was saved before the rules counted the dice: it has an own counter and spent uses of it. */
function saved ({level = 3, ruleset = "2024", own = [{id: "psi", name: NAME, max: 4, recharge: "long"}], used = {"custom:psi": 3}} = {}) {
	const char = {...newCharacter({ruleset, name: "Old"}), levels: Array.from({length: level}, () => ({class: "fighter|hb", hp: 5})), customResources: own};
	return validateCharacter({...char, state: {...char.state, resourcesUsed: used}});
}
const dice = char => evaluate(char, idx).sheet.resources.filter(r => r.name.toLowerCase() === NAME.toLowerCase());

test("the sheet has one counter, and the spent uses stay", () => {
	const char = saved();
	const [counter, ...more] = dice(char);
	assert.equal(more.length, 0);
	assert.deepEqual([counter.id, counter.max, counter.recharge, counter.origin], ["custom:psi", 4, "short1", {type: "class", name: "Psionic Power", classKey: "fighter|hb"}]);
	assert.equal(spentUses(char.state, counter), 3);
	assert.deepEqual(validateCharacter(char).state.resourcesUsed, {"custom:psi": 3});
	restCounters(char.state, [counter], "short");
	assert.equal(spentUses(char.state, counter), 2);
});

test("the number of dice is the one of the rules, also after a level", () => {
	const [counter] = dice(saved({level: 5, own: [{id: "psi", name: " psionic energy dice ", max: 4, recharge: "none"}]}));
	assert.deepEqual([counter.name, counter.max, counter.recharge], [NAME, 6, "short1"]);
});

test("a second own counter and another own counter stay", () => {
	const char = saved({own: [{id: "psi", name: NAME, max: 4, recharge: "long"}, {id: "two", name: NAME, max: 2, recharge: "long"}, {id: "die", name: "Psionic Energy Die", max: 1, recharge: "long"}]});
	const ids = evaluate(char, idx).sheet.resources.map(r => r.id);
	assert.deepEqual(ids, ["custom:psi", "custom:two", "custom:die"]);
});

test("without an own counter, the counter of the rules keeps its id", () => {
	assert.deepEqual(dice(saved({own: [], used: {}})).map(r => r.id), ["res:psionic-energy-dice:fighter|hb"]);
});

test("with the 2014 rules, the own counter stays as it was", () => {
	const [counter, ...more] = dice(saved({ruleset: "2014"}));
	assert.equal(more.length, 0);
	assert.deepEqual([counter.id, counter.max, counter.recharge, counter.origin.type], ["custom:psi", 4, "long", "custom"]);
});

test("the Foundry export gives the spent uses to the feature", () => {
	const char = saved();
	const actor = exportFoundryActor(char, evaluate(char, idx), idx);
	assert.equal(actor.items.find(i => i.name === "Psionic Power").system.uses.spent, 3);
});
