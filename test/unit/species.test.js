import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {newCharacter} from "../../shared/character.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {answer, fill} from "../../shared/engine/decisions.js";
import {availableOptions} from "../../shared/engine/randomize.js";
import {settleVariant, speciesVariants, variantOfOptions, withoutVariantOptions} from "../../shared/engine/species.js";

const key = v => `${v.name}|${v.source}`.toLowerCase();
const hero = (extra = {}) => ({...newCharacter({ruleset: "2024", name: "A"}), species: {key: "forkling|tst"}, levels: [{class: "fighter|tst", hp: null}], ...extra});
const open = r => r.choices.filter(c => c.id.startsWith("species:")).map(c => c.id);

test("variants: the player decides once, and the variant gives everything", async () => {
	const {idx} = await fixtureIndex();
	const char = hero();
	let r = evaluate(char, idx);
	assert.deepEqual(open(r), ["species:version"], "no second question for the resistance and the spells");
	const c = r.choices.find(x => x.id === "species:version");
	assert.deepEqual([c.missing, c.labelKey, c.params, c.options.map(o => o.label)], [true, "choice.speciesGroup", {name: "Legacy"}, ["Ember", "Frost"]]);
	assert.deepEqual(r.sheet.resist ?? [], []);
	r = answer(char, idx, "species:version", "forkling; frost legacy|tst").result;
	assert.deepEqual(open(r), ["species:version"]);
	assert.ok(JSON.stringify(r.sheet).includes("cold"));
	assert.ok(!r.choices.find(x => x.id === "species:version").missing);
	const filled = fill(char, idx, {ids: ["species:version"]}).char;
	assert.ok(filled.choices["species:version"], "the dice answer it too");
});

test("variants: a character with the old single answers keeps its variant", async () => {
	const {idx} = await fixtureIndex();
	const version = choices => evaluate(hero({choices}), idx).choices.find(c => c.id === "species:version");
	assert.deepEqual([version({"species:resist:0": ["fire"]}).value, version({"species:resist:0": ["fire"]}).missing], ["forkling; ember legacy|tst", false]);
	assert.equal(version({"species:spells:alt": 1}).value, "forkling; frost legacy|tst");
	assert.equal(version({"species:spells:alt": 1, "species:version": "forkling; ember legacy|tst"}).value, "forkling; ember legacy|tst", "an own answer counts first");
	assert.equal(version({"species:resist:0": ["acid"]}).value, null);
	assert.equal("fallback" in version({}), false);
});

test("variants: names of all forms, one optional variant, and a decision of a later level", () => {
	const of = (name, versions) => speciesVariants({name, entries: [{name: "T", entries: ["x"]}]}, versions.map(v => (typeof v === "string" ? {name: v, source: "X"} : v)), key);
	const labels = (...a) => of(...a).options.map(o => o.label);
	assert.deepEqual(labels("Wyrm", ["Wyrm (Black)", "Wyrm (Blue)"]), ["Black", "Blue"]);
	assert.deepEqual(labels("Wyrm (Gem)", ["Wyrm (Gem; Ruby)", "Wyrm (Gem; Opal)"]), ["Ruby", "Opal"]);
	assert.deepEqual([of("Wyrm", ["Wyrm; North Folk", "Wyrm; South Clan"]).group, labels("Wyrm", ["Wyrm; North Folk", "Wyrm; South Clan"])], [null, ["North Folk", "South Clan"]]);
	const one = of("Wyrm", ["Variant; Old Wyrm"]);
	assert.deepEqual([one.required, one.options[0].label], [false, "Variant; Old Wyrm"]);
	assert.equal(of("Wyrm", ["Wyrm; A", "Other"]).required, false);
	assert.equal(of("Wyrm", []), null);
	const late = text => of("Wyrm", ["A", "B"].map(n => ({name: `Wyrm; ${n}`, source: "X", entries: [{name: `T ${n}`, entries: [text]}]}))).level;
	assert.deepEqual(["When you reach 3rd level, you glow.", "When you reach character level 5, you glow.", "You glow. When you reach 3rd level, more."].map(late), [3, 5, 1]);
});

test("variants: only what a variant decides leaves the open species", () => {
	const base = {name: "W", resist: [{choose: {from: ["fire"]}}], skillProficiencies: [{choose: {from: ["arcana"]}}], speed: 30};
	const out = withoutVariantOptions(base, [{resist: ["fire"], skillProficiencies: base.skillProficiencies}, {resist: ["cold"], skillProficiencies: base.skillProficiencies}]);
	assert.deepEqual(out, {name: "W", skillProficiencies: base.skillProficiencies, speed: 30});
	// Two variants with the same resistance: the old answer does not say which one.
	assert.equal(variantOfOptions(base, [{name: "a", resist: ["fire"]}, {name: "b", resist: ["fire"]}], id => (id === "species:resist:0" ? ["fire"] : undefined)), null);
});

test("variants: the text of a variant settles its resistance", () => {
	const resist = [{choose: {from: ["acid", "cold", "fire"]}}];
	const settle = text => settleVariant({resist, entries: ["Fire and cold."]}, {resist, entries: ["Fire and cold.", {name: "Breath", entries: [text]}]}).resist;
	assert.deepEqual(settle("It deals {@damage 1d10} acid damage."), ["acid"]);
	assert.equal(settle("Acid or cold."), resist);
	assert.equal(settle("Placid firefly."), resist);
	assert.deepEqual(settleVariant({}, {resist: ["fire"]}).resist, ["fire"]);
});

test("species list: the older print is marked, and only when the newer one is in the list", async () => {
	const {idx} = await fixtureIndex();
	const names = set => [...set].map(r => `${r.name}|${r.source}`);
	const all = availableOptions(idx, "2014", null);
	assert.ok(names(all.species).includes("Forkling|TS1"));
	assert.deepEqual(names(all.olderSpecies), [], "the 2024 print is not in a 2014 list");
	// In a 2024 game, a species with a 2024 print is gone, as the rules say.
	assert.ok(!names(availableOptions(idx, "2024", null).species).includes("Forkling|TS1"));
	const print = {name: "Forkling", source: "TST2", size: ["M"], speed: 30, entries: []};
	const own = {...idx, races: new Map([...idx.races, ["forkling|tst2", print], ["forkling|ts1", {...idx.races.get("forkling|ts1"), reprintedAs: ["Forkling|TST2"]}]])};
	assert.deepEqual(names(availableOptions(own, "2014", null).olderSpecies), ["Forkling|TS1"]);
	assert.deepEqual(names(availableOptions(own, "2014", {mode: "blacklist", list: ["TST2"]}).olderSpecies), []);
});
