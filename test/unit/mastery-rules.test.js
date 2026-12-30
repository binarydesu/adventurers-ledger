// The rule of a mastery property on the sheet: its values, its end, and the switch of the party. The texts here are
// invented, with the words that the rules use.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {buildCompendium} from "../../server/data/compendium.js";
import {DataLoader} from "../../server/data/loader.js";
import {readHomebrewFile} from "../../server/homebrew-file.js";
import {newCharacter} from "../../shared/character.js";
import {attackRows} from "../../shared/engine/actions.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {lastingMasteries, masteryRules} from "../../shared/engine/mastery-rules.js";

const MASTERIES = [
	{name: "Scrape", source: "HBM", entries: ["If your attack roll with this weapon misses a creature, you can deal damage to it equal to the ability modifier you used to make the attack roll."]},
	{name: "Tumble", source: "HBM", entries: ["On a hit, the creature must make a Constitution saving throw ({@dc 8} plus the ability modifier used to make the attack roll and your {@variantrule Proficiency|XPHB|Proficiency Bonus})."]},
	{name: "Mark", source: "HBM", entries: ["You have {@variantrule Advantage|XPHB} on your next attack roll against it before the end of your next turn."]},
	{name: "Daze", source: "HBM", entries: ["It has Disadvantage on its next attack roll before the start of your next turn."]},
	{name: "Drag", source: "HBM", entries: ["Its Speed is lower by 10 feet until the start of your next turn."]},
	{name: "Shove", source: "HBM", entries: ["You can push the creature up to 10 feet away."]},
	{name: "Fixed", source: "HBM", entries: ["On a miss, you deal 2 damage. On a hit, the creature makes a DC 12 Strength saving throw."]},
];
const WEAPON = {source: "HBM", edition: "one", type: "M", rarity: "none", weaponCategory: "martial", dmg1: "1d10", dmgType: "S", weapon: true, property: []};
const weapon = (mastery, extra = {}) => ({...WEAPON, name: `${mastery} Blade`, mastery: [`${mastery}|HBM`], ...extra});

/** An index with the test data and the homebrew above. */
async function brewIndex () {
	const {res} = await fixtureIndex();
	const bundle = JSON.parse(res.json);
	const weapons = [...MASTERIES.map(m => weapon(m.name)), weapon("Scrape", {name: "Quick Blade", property: ["F"]})];
	return createIndex({
		...bundle,
		itemMastery: [...bundle.itemMastery, ...MASTERIES],
		baseitem: [...bundle.baseitem, ...weapons],
		sources: [...bundle.sources, {id: "HBM", homebrew: {brewId: "b"}}],
	});
}

const fighter = (names, {str = 16, dex = 12, ...more} = {}) => ({
	...newCharacter({ruleset: "2024"}),
	abilities: {method: "manual", base: {str, dex, con: 10, int: 10, wis: 10, cha: 10}},
	levels: [{class: "fighter|tst", hp: null}],
	inventory: names.map((name, i) => ({id: `w${i}`, ref: `${name.toLowerCase()}|hbm`, qty: 1, equipped: true})),
	pools: {mastery: names.map(name => `${name.toLowerCase()}|hbm`)},
	...more,
});
const rulesOf = (char, idx, opts) => evaluate(char, idx, opts).sheet.attacks.filter(a => !a.unarmed).map(a => a.masteryRules);
const partyWith = variants => ({sourcePolicy: {mode: "all", list: [], variants}});

test("a mastery that deals damage on a miss has the ability modifier of the attack, and never less than 0", async () => {
	const idx = await brewIndex();
	assert.deepEqual(rulesOf(fighter(["Scrape Blade"]), idx), [[{key: "scrape|hbm", name: "Scrape", missDamage: 3}]]);
	assert.deepEqual(rulesOf(fighter(["Scrape Blade"], {str: 8}), idx), [[{key: "scrape|hbm", name: "Scrape", missDamage: 0}]]);
	assert.deepEqual(rulesOf(fighter(["Quick Blade"], {dex: 18}), idx), [[{key: "scrape|hbm", name: "Scrape", missDamage: 4}]], "the attack uses Dexterity");
});

test("a mastery with a saving throw has its ability and the DC of the attack", async () => {
	const idx = await brewIndex();
	assert.deepEqual(rulesOf(fighter(["Tumble Blade"]), idx), [[{key: "tumble|hbm", name: "Tumble", save: {ability: "con", dc: 13}}]]);
});

test("a text with other numbers gets no values, and a mastery without a text keeps its name", async () => {
	const idx = await brewIndex();
	assert.deepEqual(rulesOf(fighter(["Fixed Blade", "Shove Blade"]), idx), [[{key: "fixed|hbm", name: "Fixed"}], [{key: "shove|hbm", name: "Shove"}]]);
	idx.itemMasteries.delete("shove|hbm");
	assert.deepEqual(rulesOf(fighter(["Shove Blade"]), idx), [[{key: "shove|hbm", name: "Shove"}]]);
});

test("a very long text gives no values", () => {
	const valuesOf = text => masteryRules({itemMasteries: new Map([["epic|hbm", {name: "Epic", source: "HBM", entries: [text]}]])}, {mastery: ["Epic|HBM"]}, {abilityMod: 3, pb: 2});
	const [{entries: [rule]}] = MASTERIES;
	assert.deepEqual(valuesOf(rule), [{key: "epic|hbm", name: "Epic", missDamage: 3}]);
	const start = performance.now();
	assert.deepEqual(valuesOf(`${rule} ${"On a miss, damage equal to nothing, ".repeat(400)}`), [{key: "epic|hbm", name: "Epic"}]);
	assert.ok(performance.now() - start < 500);
});

test("a homebrew file keeps its masteries when somebody loads it", async () => {
	const file = {_meta: {sources: [{json: "HBM", full: "Book of Masteries"}]}, itemMastery: [...MASTERIES, {name: "Broken", source: "HBM", entries: "no list"}], baseitem: [weapon("Scrape")]};
	const {data} = readHomebrewFile(JSON.stringify(file), {maxBytes: 1e6, isOfficial: () => false});
	const {dir} = await fixtureIndex();
	const idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [{id: "b", name: "Brew", data}], () => {})).json));
	assert.deepEqual(rulesOf(fighter(["Scrape Blade"]), idx), [[{key: "scrape|hbm", name: "Scrape", missDamage: 3}]]);
	assert.ok(lastingMasteries(idx, {ruleset: "2024"}).some(m => m.key === "mark|hbm"));
});

test("a weapon that the player did not choose has no mastery", async () => {
	const idx = await brewIndex();
	assert.deepEqual(rulesOf({...fighter(["Scrape Blade"]), pools: {}}, idx), [[]]);
});

test("the masteries that last until the next turn of the attacker can be marked, also those of homebrew", async () => {
	const idx = await brewIndex();
	const names = opts => lastingMasteries(idx, {ruleset: "2024", ...opts}).filter(m => m.key.endsWith("|hbm")).map(m => `${m.name}:${m.until}`);
	assert.deepEqual(names(), ["Daze:start", "Drag:start", "Mark:end"]);
	assert.deepEqual(names({policy: {mode: "blacklist", list: ["HBM"]}}), []);
	assert.deepEqual(names({policy: {mode: "all", list: [], variants: {mastery: "off"}}}), []);
	assert.deepEqual(names({ruleset: "2014"}), [], "the 2014 rules have no masteries");
});

test("without masteries in the party, the character has none, and the choice stays for later", async () => {
	const idx = await brewIndex();
	const char = fighter(["Scrape Blade"]);
	const off = evaluate(char, idx, partyWith({mastery: "off"}));
	assert.deepEqual(off.sheet.masteries, []);
	assert.deepEqual(off.sheet.attacks[0].mastery, []);
	assert.deepEqual(off.sheet.attacks[0].masteryRules, []);
	assert.equal(off.pools.some(p => p.id === "mastery"), false);
	assert.equal(off.features.some(f => f.name === "Weapon Mastery"), false);
	assert.deepEqual(char.pools, {mastery: ["scrape blade|hbm"]});
	const on = evaluate(char, idx, partyWith({}));
	assert.deepEqual(on.sheet.attacks[0].mastery, ["Scrape"]);
	assert.ok(on.features.some(f => f.name === "Weapon Mastery"));
});

test("without masteries, the second light weapon takes a bonus action again", async () => {
	const {idx} = await fixtureIndex();
	const char = {
		...fighter([]),
		inventory: ["a", "b"].map(id => ({id, ref: "dagger|tst", qty: 1, equipped: true})),
		pools: {mastery: ["dagger|tst"]},
	};
	const bonusActions = variants => attackRows(evaluate(char, idx, partyWith(variants)).sheet.attacks).rows.filter(row => row.type === "bonus").map(row => row.name);
	assert.deepEqual(bonusActions({}), []);
	assert.deepEqual(bonusActions({mastery: "off"}), ["Dagger", "Dagger"]);
});

test("a character of the 2014 rules is the same with and without the switch", async () => {
	const {idx} = await fixtureIndex();
	const char = {...fighter([]), ruleset: "2014", levels: [{class: "barbarian|ts1", hp: null}]};
	assert.deepEqual(evaluate(char, idx, partyWith({mastery: "off"})), evaluate(char, idx, partyWith({})));
});
