// The options that the text of a species trait gives for good: one at level 1, and one more at a later level. All names are invented.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex, seededRand} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {answer, fill, pick} from "../../shared/engine/decisions.js";
import {traitOptions} from "../../shared/engine/species.js";
import {newCharacter} from "../../shared/character.js";

const item = (name, entry) => ({type: "item", name, entry});
const GRAFTS = {type: "entries", name: "Grafts", entries: [
	"Your body changes twice in your life.",
	"At 1st level, choose one of the following options:",
	{type: "list", items: [item("Hooks", "You have a climbing speed equal to your walking speed."), item("Gills", "You can breathe air and water, and you have a swimming speed equal to your walking speed."), item("Sail", "You fall slowly.")]},
	"At 5th level, your body changes again. Choose one of the options you didn't take at 1st level, or one of the following options:",
	{type: "list", items: [item("Plates", "Your back is hard. You gain a +1 bonus to AC when you're not wearing heavy armor."), item("Spit", "As an action, you spit. You gain a +5 bonus to AC until your next turn.")]},
]};
const [ONE, FIVE] = ["species:option:grafts:1", "species:option:grafts:5"];

let idx;
before(async () => {
	const base = (await fixtureIndex()).idx;
	const species = (name, entries) => ({name, source: "HB", size: ["M"], speed: 30, entries});
	idx = {...base, races: new Map(base.races).set("graftling|hb", species("Graftling", [GRAFTS])).set("plainling|hb", species("Plainling", [{type: "entries", name: "Grafts", entries: ["Each time you rest, choose one of the following options:", GRAFTS.entries[2]]}]))};
});
const hero = (level = 1, choices = {}, worn = [], extra = {}) => ({
	...newCharacter({ruleset: "2014", name: "Graft"}), abilities: {method: "manual", base: {str: 16, dex: 14, con: 10, int: 10, wis: 10, cha: 10}}, species: {key: "graftling|hb"},
	levels: Array.from({length: level}, () => ({class: "fighter|tst", hp: null})), inventory: worn.map((ref, i) => ({id: `i${i}`, ref, qty: 1, equipped: true})), choices, ...extra,
});
const asked = res => res.choices.filter(c => c.id.startsWith("species:option:"));

test("a trait with options for good asks at each of its levels", () => {
	for (const ruleset of ["2014", "2024"]) assert.deepEqual(asked(evaluate(hero(4, {}, [], {ruleset}), idx)).map(c => [c.id, c.missing, c.options.map(o => o.value)]), [[ONE, true, ["hooks", "gills", "sail"]]]);
	const [first, second] = asked(evaluate(hero(5, {[ONE]: ["gills"]}), idx));
	assert.deepEqual([first.value, first.missing], [["gills"], false]);
	assert.deepEqual([second.id, second.missing, second.options.map(o => o.value)], [FIVE, true, ["plates", "spit", "hooks", "sail"]], "not the option from level 1");
	assert.deepEqual(asked(evaluate(hero(5, {[ONE]: ["plates"], [FIVE]: ["gills"]}), idx)).map(c => c.value), [[], ["gills"]], "an option of level 5 is no answer at level 1");
	assert.deepEqual(asked(evaluate(hero(5, {}, [], {species: {key: "plainling|hb"}}), idx)), [], "a choice for a time");
});

test("the options have the effect of their text and stand on the sheet", () => {
	const speed = (...args) => evaluate(hero(...args), idx).sheet.speed;
	assert.deepEqual(speed(1), {walk: 30});
	assert.deepEqual(speed(1, {[ONE]: ["hooks"]}), {walk: 30, climb: 30});
	assert.deepEqual(speed(1, {[ONE]: ["gills"]}), {walk: 30, swim: 30});
	assert.deepEqual(speed(5, {[ONE]: ["gills"], [FIVE]: ["hooks"]}), {walk: 30, swim: 30, climb: 30});
	const names = evaluate(hero(5, {[ONE]: ["sail"], [FIVE]: ["plates"]}), idx).features.filter(f => f.origin.type === "species").map(f => f.name);
	assert.deepEqual(names, ["Grafts", "Sail", "Plates"]);
	const ac = (choice, worn) => evaluate(hero(5, {[ONE]: ["sail"], [FIVE]: [choice]}, worn), idx).sheet.ac.value;
	assert.deepEqual([[], ["leather armor|tst"], ["shield|tst"], ["chain mail|tst"]].map(worn => ac("plates", worn)), [13, 14, 15, 16]);
	assert.equal(ac("spit", []), 12, "only for a time");
});

test("the answers work with the dice and go with the species", () => {
	const filled = fill(hero(5), idx, {ids: [ONE, FIVE], rand: seededRand(3)});
	assert.ok(asked(filled.result).every(c => !c.missing));
	const set = answer(hero(5, {[ONE]: ["sail"]}), idx, FIVE, ["plates"]).char;
	const other = pick(set, idx, "species", "testling|tst").char;
	assert.deepEqual(Object.keys(other.choices).filter(id => id.startsWith("species:")), []);
});

test("only the known form of the text gives options", () => {
	for (const entries of [null, "text", [null, 5], ["At 1st level, choose one of the following options:"], ["At 1st level, choose one of the following options:", {type: "list", items: ["Hooks", "Gills"]}], ["At 1st level, choose one of the following options:", {type: "list", items: [item("Hooks", "x")]}]]) assert.deepEqual(traitOptions({name: "Grafts", entries}), []);
	assert.deepEqual(traitOptions(null), []);
	assert.deepEqual(traitOptions(GRAFTS).map(l => [l.level, l.options.length]), [[1, 3], [5, 5]]);
});

test("a list that comes at a later level says its level, so that two lists of one trait are not the same", () => {
	const labels = asked(evaluate(hero(5), idx)).map(c => [c.labelKey, c.params.level]);
	assert.deepEqual(labels, [["choice.featureOption", 1], ["choice.featureOptionLevel", 5]]);
});

test("the actions of the sheet have only the options that the player picked", () => {
	const names = (choices, ruleset) => evaluate(hero(5, choices, [], {ruleset}), idx).sheet.actions.rows.map(({name}) => name);
	for (const ruleset of ["2014", "2024"]) {
		assert.equal(names({}, ruleset).includes("Spit"), false);
		assert.equal(names({[ONE]: ["sail"], [FIVE]: ["spit"]}, ruleset).filter(name => name === "Spit").length, 1);
	}
});
