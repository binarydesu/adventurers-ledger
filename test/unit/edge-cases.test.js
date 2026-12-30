// Cases at the edge of a rule or a limit. Each one was a place where a small fault in the code stayed without a red test.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {equipmentTypeOptions, resolveItem} from "../../shared/engine/items.js";
import {applyCopy, isSafePath} from "../../server/data/copy.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const hero = (extra = {}) => ({
	...newCharacter({ruleset: "2024"}),
	species: {key: "testling|tst"},
	background: {key: "sentinel|tst"},
	abilities: {method: "manual", base: {str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10}},
	levels: [{class: "fighter|tst", hp: null}],
	...extra,
});
const str = n => ({method: "manual", base: {str: n, dex: 10, con: 10, int: 10, wis: 10, cha: 10}});

test("only heavy armor that is worn slows a weak character", () => {
	const walk = (inventory, abilities = str(10)) => evaluate(hero({inventory, abilities}), idx).sheet.speed.walk;
	const mail = equipped => ({id: "a", ref: "chain mail|tst", qty: 1, equipped});
	assert.equal(walk([mail(false)]), 30, "in the bag");
	assert.equal(walk([{id: "s", ref: "shield|tst", qty: 1, equipped: true}]), 30, "a shield is no heavy armor");
	assert.equal(walk([mail(true)]), 20, "10 feet less");
	assert.equal(walk([mail(true)], str(13)), 30, "strong enough");
});

test("an unarmed strike deals 1 + Strength, so a weak character deals 0, in both rules versions", () => {
	for (const ruleset of ["2014", "2024"]) {
		const damage = n => evaluate({...hero({abilities: str(n)}), ruleset}, idx).sheet.attacks.find(a => a.unarmed).damage;
		assert.deepEqual([damage(16), damage(10), damage(8), damage(6)], ["4", "1", "0", "0"], ruleset);
	}
});

test("an attack shows the mastery of a chosen kind only, also for a magic weapon of this kind", () => {
	const inventory = [
		{id: "a", ref: "longsword|tst", qty: 1, equipped: true},
		{id: "b", ref: "longbow|tst", qty: 1, equipped: true},
		{id: "c", variant: "+1 weapon|tst", base: "longsword|tst", qty: 1, equipped: true},
	];
	const {attacks} = evaluate(hero({inventory, pools: {mastery: ["longsword|tst"]}}), idx).sheet;
	assert.deepEqual(["a", "b", "c"].map(id => attacks.find(a => a.id === id).mastery), [["Sap"], [], ["Sap"]]);
});

test("of a background, only the entry named \"Feature\" becomes a feature", () => {
	const copy = {...idx, backgrounds: new Map(idx.backgrounds)};
	const clerk = idx.backgrounds.get("clerk|ts1");
	copy.backgrounds.set("clerk|ts1", {...clerk, entries: [...clerk.entries, {type: "entries", name: "Suggested Characteristics", entries: ["You like ink."]}, "A text."]});
	const {features} = evaluate(hero({ruleset: "2014", background: {key: "clerk|ts1"}}), copy);
	assert.deepEqual(features.filter(f => f.origin.type === "background").map(f => f.name), ["Paperwork"]);
});

test("a chosen spellcasting ability of a species counts for its spells", () => {
	const copy = {...idx, races: new Map(idx.races)};
	copy.races.set("testling|tst", {...idx.races.get("testling|tst"), additionalSpells: [{ability: {choose: ["int", "wis"]}, known: {1: ["spark|tst#c"]}}]});
	const base = evaluate(hero(), copy);
	const choice = base.choices.find(c => c.id.endsWith(":spells:ability"));
	assert.ok(choice.missing, "the choice is open");
	const chosen = evaluate(hero({choices: {[choice.id]: ["wis"]}}), copy);
	assert.equal(chosen.sheet.spellcasting.other.find(g => g.name === "Spark").ability, "wis");
});

test("a class keeps the spells that it gives as known apart from the ones that it gives as prepared", () => {
	const copy = {...idx, classes: new Map(idx.classes)};
	copy.classes.set("wizard|tst", {...idx.classes.get("wizard|tst"), additionalSpells: [{known: {1: ["spark|tst#c"]}, prepared: {1: ["mend wounds|tst"]}}]});
	const [block] = evaluate(hero({levels: [{class: "wizard|tst", hp: null}]}), copy).sheet.spellcasting.classes;
	assert.deepEqual([block.bonusKnown, block.alwaysPrepared], [["spark|tst"], ["mend wounds|tst"]]);
});

test("a spell of the arcanum kind comes at its level and not before", () => {
	const copy = {...idx, classes: new Map(idx.classes)};
	copy.classes.set("wizard|tst", {...idx.classes.get("wizard|tst"), spellsKnownProgressionFixedByLevel: {3: {1: 1}}});
	const has = n => evaluate(hero({levels: Array.from({length: n}, () => ({class: "wizard|tst", hp: null}))}), copy).choices.some(c => c.id === "spells:wizard|tst:arcanum:1");
	assert.deepEqual([has(2), has(3)], [false, true]);
});

test("a choice of any language never offers a secret one", () => {
	const copy = {...idx, languages: new Map(idx.languages), races: new Map(idx.races)};
	copy.languages.set("whisper|tst", {name: "Whisper", source: "TST", type: "secret"});
	copy.languages.set("druidic|tst", {name: "Druidic", source: "TST", type: "standard"});
	copy.races.set("testling|tst", {...idx.races.get("testling|tst"), languageProficiencies: [{any: 1}]});
	const options = evaluate(hero({ruleset: "2014"}), copy).choices.filter(c => /lang/.test(c.id)).flatMap(c => c.options.map(o => o.value));
	assert.ok(options.includes("elvish"), "there is a choice");
	assert.ok(!options.includes("whisper") && !options.includes("druidic"));
});

test("the warning about an unknown item names the item", () => {
	const {warnings} = evaluate(hero({inventory: [{id: "a", ref: "lost thing|tst", qty: 1}]}), idx);
	assert.deepEqual(warnings.find(w => w.key === "warn.unknownItem").params, {ref: "lost thing|tst"});
});

test("an own weight counts without an own name, and the name without a weight", () => {
	assert.equal(resolveItem(idx, {ref: "longsword|tst", name: " Old Friend "}).displayName, "Old Friend");
	assert.equal(resolveItem(idx, {ref: "longsword|tst", weight: 5}).weight, 5);
	assert.equal(resolveItem(idx, {ref: "longsword|tst"}).weight, 3);
});

test("starting equipment tells melee weapons from ranged weapons", () => {
	const names = type => equipmentTypeOptions(idx, "2024", type);
	assert.ok(names("weaponMartialMelee").includes("longsword|tst") && !names("weaponMartialMelee").includes("longbow|tst"));
	assert.ok(names("weaponMartialRanged").includes("longbow|tst") && !names("weaponMartialRanged").includes("longsword|tst"));
});

test("_mod: the change for all lists comes last, in any order of the file", () => {
	const parent = {name: "Base", source: "A", action: [{name: "Bite", entries: ["cold"]}]};
	const all = {"*": {mode: "replaceTxt", replace: "cold", with: "hot"}};
	const own = {action: {mode: "appendArr", items: {name: "Claw", entries: ["cold"]}}};
	for (const _mod of [{...all, ...own}, {...own, ...all}]) {
		const out = applyCopy(parent, {name: "Child", source: "B", _copy: {name: "Base", source: "A", _mod}});
		assert.deepEqual(out.action.map(a => a.entries[0]), ["hot", "hot"]);
	}
});

test("_mod: replaceOrAppendArr replaces an entry, or appends it when there is none", () => {
	const run = replace => applyCopy({name: "Base", source: "A", entries: ["one", "two"]}, {name: "Child", source: "B", _copy: {name: "Base", source: "A", _mod: {entries: {mode: "replaceOrAppendArr", replace, items: "new"}}}}).entries;
	assert.deepEqual([run("one"), run("three")], [["new", "two"], ["one", "two", "new"]]);
});

test("limits: the largest allowed size passes, and one more does not", () => {
	const path = n => Array.from({length: n}, () => "a");
	assert.deepEqual([isSafePath(path(16)), isSafePath(path(17)), isSafePath([])], [true, false, false]);
	const keys = n => validateCharacter(hero({choices: {x: Object.fromEntries(Array.from({length: n}, (_, i) => [`k${i}`, 1]))}}));
	assert.equal(Object.keys(keys(20).choices.x).length, 20);
	assert.throws(() => keys(21), /too many keys/);
	const books = list => validateCharacter(hero({sourcePolicy: {mode: "whitelist", list}})).sourcePolicy.list.length;
	assert.equal(books(Array.from({length: 300}, (_, i) => `S${i}`)), 300);
	assert.throws(() => books(Array.from({length: 301}, (_, i) => `S${i}`)), /invalid list/);
	assert.throws(() => books("TST"), /invalid list/);
});
