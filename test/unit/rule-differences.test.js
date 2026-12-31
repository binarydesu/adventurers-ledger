// Rules that the 2014 and the 2024 version answer in different ways, each with a character of both versions. The rules with
// more cases have a test file of their own. All names are invented.
import fs from "node:fs";
import path from "node:path";
import {before, test} from "node:test";
import assert from "node:assert/strict";
import {newCharacter} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {suggestEncounters} from "../../shared/engine/encounter.js";
import {RULES, ruleFor} from "../../shared/engine/rule-differences.js";
import {buildMonsterStat} from "../../shared/monster-stat.js";
import {fixtureData, keeperCase} from "../helpers/keeper.mjs";

const VERSIONS = ["2014", "2024"];
/** What a test gives for the 2014 rules and for the 2024 rules. */
const inBoth = read => VERSIONS.map(read);

const weapon = (name, more) => ({name, source: "HB", rarity: "none", weapon: true, weaponCategory: "martial", property: [], dmg1: "1d6", dmgType: "S", ...more});
let idx;
before(() => {
	const data = fixtureData();
	const cls = (name, more) => data.class.push({name, source: "HB", hd: {number: 1, faces: 8}, proficiency: ["str", "con"], startingProficiencies: {weapons: ["simple", "martial"]}, classFeatures: [], ...more});
	cls("Monk", {classTableGroups: [{colLabels: ["Martial Arts"], rows: Array.from({length: 20}, () => [{type: "dice", toRoll: [{number: 1, faces: 10}]}])}]});
	cls("Rager", {
		classFeatures: ["Rage|Rager|HB|1", "Strong Arm|Rager|HB|1"],
		classTableGroups: [{colLabels: ["Rage Damage"], rows: Array.from({length: 20}, () => [{type: "bonus", value: 2}])}],
	});
	const feature = (name, text) => data.classFeature.push({name, source: "HB", className: "Rager", classSource: "HB", level: 1, entries: [text]});
	feature("Rage", "While raging, you have resistance to slashing damage.");
	feature("Strong Arm", "When you attack with a ranged weapon, you can use your Strength modifier, instead of Dexterity, for the attack and damage rolls.");
	data.baseitem.push(
		weapon("Light Bow", {type: "R", property: ["L", "A"], range: "30/120"}), weapon("Light Blade", {type: "M", property: ["L"]}),
		weapon("Heavy Club", {type: "M", weaponCategory: "simple", property: ["2H"]}), weapon("Shortsword", {type: "M", property: []}),
	);
	idx = createIndex(data);
});

const sheetOf = (ruleset, cls, gear, more = {}) => evaluate({
	...newCharacter({ruleset}), abilities: {method: "manual", base: {str: 16, dex: 12, con: 10, int: 10, wis: 10, cha: 10}}, levels: [{class: cls, hp: null}],
	inventory: gear.map((ref, i) => ({id: `i${i}`, ref, qty: 1, equipped: true})), ...more,
}, idx).sheet;
const attackWith = (...args) => sheetOf(...args).attacks.find(a => a.id === "i0");

test("two light weapons: only melee weapons in the 2014 rules, each light weapon in the 2024 rules", () => {
	const hasOffhand = (...gear) => inBoth(ruleset => Boolean(attackWith(ruleset, "fighter|tst", gear).offhand));
	assert.deepEqual(hasOffhand("light bow|hb", "light blade|hb"), [false, true]);
	assert.deepEqual(hasOffhand("light blade|hb", "dagger|tst"), [true, true]);
});

test("the damage of a rage: a ranged attack with Strength has it only in the 2024 rules", () => {
	const state = {...newCharacter().state, modes: {"state-rage": "on"}};
	const damageOf = (ref, more) => inBoth(ruleset => attackWith(ruleset, "rager|hb", [ref], more).damage);
	assert.deepEqual(damageOf("light blade|hb", {state}), ["1d6+5", "1d6+5"]);
	assert.deepEqual(damageOf("light bow|hb", {}), ["1d6+3", "1d6+3"], "without a rage");
	assert.deepEqual(damageOf("light bow|hb", {state}), ["1d6+3", "1d6+5"]);
});

test("monk weapons: the 2014 rules name the shortsword, the 2024 rules take light martial weapons", () => {
	const hasMonkDie = ref => inBoth(ruleset => attackWith(ruleset, "monk|hb", [ref]).damage.startsWith("1d10"));
	assert.deepEqual(hasMonkDie("light blade|hb"), [false, true]);
	assert.deepEqual(hasMonkDie("shortsword|hb"), [true, false]);
	assert.deepEqual(hasMonkDie("heavy club|hb"), [false, true], "a simple weapon for two hands");
});

test("a shield without training: the warning says what the rules version takes away", () => {
	const wearing = ruleset => {
		const {warnings, sheet} = evaluate({...newCharacter({ruleset}), levels: [{class: "monk|hb", hp: null}], inventory: [{id: "a", ref: "shield|tst", qty: 1, equipped: true}]}, idx);
		return [warnings.map(w => w.key).filter(key => key.includes("shield")), sheet.ac.value];
	};
	assert.deepEqual(inBoth(wearing), [[["warn.shieldProficiency"], 12], [["warn.shieldNoTraining"], 10]]);
});

test("Wild Shape: bonuses and states of the species stay in the 2014 rules only", () => {
	const form = buildMonsterStat({name: "Mock Boar", source: "TST", size: ["M"], type: "beast", ac: [11], hp: {average: 20, formula: "3d8 + 6"}, speed: {walk: 40}, cr: "1", str: 17, dex: 8, con: 15, int: 2, wis: 9, cha: 5}, "mock boar|tst");
	const inForm = traits => inBoth(ruleset => {
		const {char, idx: data} = keeperCase({ruleset, species: {entries: traits.map(([name, text]) => ({type: "entries", name, entries: [text]}))}});
		return evaluate(char, data, {form}).sheet;
	});
	const alert = inForm([["Alert Mind", "You gain a +2 bonus to initiative rolls."]]);
	assert.deepEqual(alert.map(sheet => sheet.initiative), [1, -1]);
	const moss = inForm([["Moss Skin", "While you are transformed by your Wild Shape feature, you gain a +2 bonus to AC as moss covers you."]]);
	assert.deepEqual(moss.map(sheet => sheet.ac.value), [13, 11], "what the trait gives only in a form");
	const shifting = inForm([["Shifting", "As a bonus action, you can shift for 1 minute. While shifted, you have resistance to cold damage."]]);
	assert.deepEqual(shifting.map(({states}) => (states || []).map(state => state.name)), [["Shifting"], []]);
});

test("suggested fights: two monsters count double in the 2014 rules, so the app looks for weaker ones", () => {
	const crs = [["1/8", 45], ["1/4", 48], ["1/2", 88], ["1", 92]];
	const budgetOf = steps => Array.from({length: 20}, () => steps);
	const tables = {xp: crs, budget: {2014: budgetOf([20, 40, 60, 80]), 2024: budgetOf([40, 50, 60])}, multipliers: [[1, 1], [2, 2]]};
	const pool = crs.map(([cr, xp]) => ({k: `m${cr}`, name: `M${cr}`, source: "HB", cr, type: "beast", xp}));
	const found = (ruleset, difficulty) => suggestEncounters({pool, levels: [1, 1, 1, 1], tables, ruleset, difficulty, shape: "pair", rand: () => 1})
		.map(({monsters, result}) => [monsters.map(m => m.xp), result.adjusted]);
	assert.deepEqual(found("2014", "medium"), [[[45, 48], 186]], "from 160 to 239 experience points");
	assert.deepEqual(found("2024", "moderate"), [[[88, 92], 180]], "from 161 to 200 experience points");
});

const ROOT = path.resolve(import.meta.dirname, "../..");
const codeOf = folder => fs.readdirSync(path.join(ROOT, folder), {recursive: true}).filter(name => /\.jsx?$/.test(name))
	.map(name => ({name: path.posix.join(folder, name.replaceAll("\\", "/")), text: fs.readFileSync(path.join(ROOT, folder, name), "utf8")}));

test("each question has an answer for both versions, and the answers differ", () => {
	for (const [question, answers] of Object.entries(RULES)) {
		assert.deepEqual(Object.keys(answers), VERSIONS, question);
		assert.ok(VERSIONS.every(version => answers[version] !== undefined), question);
		assert.notDeepEqual(answers["2014"], answers["2024"], question);
	}
});

test("the app asks each question, and no question that the table does not have", () => {
	const asked = [...codeOf("shared"), ...codeOf("client/src")].flatMap(({text}) => [...text.matchAll(/\bruleFor\([^()]*, "(\w+)"\)/g)].map(match => match[1]));
	assert.deepEqual([...new Set(asked)].sort(), Object.keys(RULES).sort());
	assert.throws(() => ruleFor("2014", "unknown"), /No rule "unknown"/);
	assert.equal(ruleFor(undefined, "drinkCosts"), ruleFor("2024", "drinkCosts"));
});

test("the rules engine compares the version only where entries, books and stored values are read", () => {
	const allowed = [
		"rules-version.js", "core-books.js", "rule-differences.js", "loot-generator.js", "decisions.js", "random-character.js", "collect/rules.js",
	].map(name => `shared/engine/${name}`);
	const comparing = codeOf("shared/engine").filter(({text}) => /ruleset (?:===|!==) "20[12]4"/.test(text)).map(({name}) => name);
	assert.deepEqual(comparing.filter(name => !allowed.includes(name)), [], "ask rule-differences.js with ruleFor");
});
