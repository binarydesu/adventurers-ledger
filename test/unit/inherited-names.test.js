// Every plain object also finds names such as "constructor". Homebrew can use such a name for a column, a feature, a
// class, a size or a kind of damage. The lookup tables of the rules must not find anything for it.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {buildCounters} from "../../shared/engine/counters.js";
import {assignArray, classAbilityPriority} from "../../shared/engine/randomize.js";
import {damageTypeName} from "../../shared/engine/items.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {rulesOf} from "../../shared/engine/collect/rules.js";
import {spellsOfFilter} from "../../shared/engine/collect/spell-search.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {newCharacter} from "../../shared/character.js";

const NAMES = ["Constructor", "__proto__", "toString", "valueOf", "hasOwnProperty"];

let bundle;
before(async () => { bundle = (await fixtureIndex()).res.json; });

test("a column of the class table with an inherited name is no counter", () => {
	const rows = [[...NAMES.map(() => 3), 2, 4]];
	const cls = {name: "Maker", classTableGroups: [{colLabels: [...NAMES, "Rages", "{@b Ki Points}"], rows}]};
	const list = buildCounters({ruleset: "2024", classes: [{key: "maker|hb", level: 1, cls}], mod: {}, pb: 2, totalLevel: 1});
	assert.deepEqual(list.map(c => [c.name, c.max, c.recharge]), [["Rages", 2, "short1"], ["Ki Points", 4, "short"]]);
});

const sheet = (change, char = {}, ruleset = "2024") => {
	const data = JSON.parse(bundle);
	change(data);
	return evaluate({...newCharacter({ruleset, name: "A"}), abilities: {method: "manual", base: {str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 10}}, levels: [{class: "fighter|tst", hp: null}], ...char}, createIndex(data)).sheet;
};

test("features with an inherited name change no attack", () => {
	const plain = sheet(() => {});
	const named = sheet(data => {
		const fighter = data.class.find(c => c.name === "Fighter" && c.source === "TST");
		for (const name of NAMES) {
			fighter.classFeatures.push(`${name}|Fighter|TST|1`);
			data.classFeature.push({name, source: "TST", className: "Fighter", classSource: "TST", level: 1, entries: ["Nothing."]});
		}
	});
	assert.deepEqual([plain.attacksPerAction, plain.criticalFrom], [1, 20]);
	assert.deepEqual([named.attacksPerAction, named.criticalFrom, named.attacks], [1, 20, plain.attacks]);
});

test("a class with an inherited name has the usual order of abilities", () => {
	for (const name of NAMES) assert.deepEqual(classAbilityPriority({name}), classAbilityPriority({name: "Other"}), name);
	assert.deepEqual(classAbilityPriority({name: "Monk"}).slice(0, 2), ["dex", "wis"]);
	Object.freeze(Object.prototype); // as the server does
	const odd = {name: "Monk", primaryAbility: [{constructor: true, luck: true, wis: true}]};
	assert.deepEqual(classAbilityPriority(odd).slice(0, 2), ["wis", "dex"]);
	assert.equal(assignArray([15, 14, 13, 12, 10, 8], classAbilityPriority(odd)).wis, 15);
});

test("a kind of damage with an inherited name is only its name", () => {
	for (const name of ["constructor", "toString"]) assert.equal(damageTypeName(name), name);
	assert.deepEqual([damageTypeName("S"), damageTypeName(undefined)], ["slashing", ""]);
});

const species = fields => data => data.race.push({name: "Oddling", source: "TST", size: ["M"], speed: 30, entries: [], ...fields});
const oddling = {species: {key: "oddling|tst"}};

test("a species with an inherited name as its size, a skill or an ability keeps its numbers", () => {
	const plain = sheet(species({}), oddling);
	const size = sheet(species({size: ["constructor"]}), oddling);
	assert.deepEqual(size.carry, plain.carry);
	assert.deepEqual(sheet(species({skillProficiencies: [{constructor: true, arcana: true}]}), oddling).skills, sheet(species({skillProficiencies: [{arcana: true}]}), oddling).skills);
	const armor = sheet(species({entries: [{type: "entries", name: "Natural Armor", entries: ["Your AC is 13 + your constructor modifier."]}]}), oddling, "2014");
	assert.equal(armor.ac.value, 13);
});

test("the choice of a size with an inherited name has a text", () => {
	const data = JSON.parse(bundle);
	species({size: ["S", "constructor"]})(data);
	const {choices} = evaluate({...newCharacter({ruleset: "2024", name: "A"}), ...oddling}, createIndex(data));
	assert.deepEqual(choices.find(c => c.id === "species:size").options.map(o => o.label), ["Small", "constructor"]);
});

test("a filter for spells with an inherited name reads its other parts", () => {
	Object.freeze(Object.prototype); // as the server does
	const spells = choose => {
		const data = JSON.parse(bundle);
		data.feat.push({name: "Odd Magic", source: "TST", category: "O", entries: [], additionalSpells: [{known: {_: [{choose}]}}]});
		const idx = createIndex(data);
		return spellsOfFilter(rulesOf(newCharacter({ruleset: "2024", name: "A"}), idx), choose).map(o => o.value);
	};
	assert.ok(spells("level=0").length);
	assert.deepEqual(spells("constructor=1|toString=2|level=0"), spells("level=0"));
});
