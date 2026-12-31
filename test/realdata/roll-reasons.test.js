// What gear, conditions and class features do to the rolls and the defenses, on real data, with the names that the sheet
// shows as the reason. The expected values come from the texts of the rules.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {d20Tags, rollReasons} from "../../shared/engine/roll-mods.js";
import {newCharacter} from "../../shared/character.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
const BOOKS = {2014: {phb: "phb", dmg: "dmg"}, 2024: {phb: "xphb", dmg: "xdmg"}};
const RULESETS = Object.entries(BOOKS);
const SCORES = {str: 14, dex: 14, con: 14, int: 10, wis: 10, cha: 10};

let idx;
test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

const inUse = refs => refs.map((ref, i) => ({id: `item${i}`, ref, qty: 1, equipped: true, attuned: true}));

/** A character of one class. The other values are the ones that the test is about. */
function sheetOf (ruleset, {cls, level, subclass, species = "human", items = [], state = {}, base = SCORES}) {
	const {phb} = BOOKS[ruleset];
	const char = newCharacter({ruleset});
	return evaluate({
		...char,
		species: {key: `${species}|${phb}`},
		levels: Array.from({length: level}, () => ({class: `${cls}|${phb}`, hp: null})),
		subclasses: subclass ? {[`${cls}|${phb}`]: `${cls}|${phb}|${subclass}|${phb}`} : {},
		abilities: {method: "manual", base},
		inventory: inUse(items),
		state: {...char.state, ...state},
	}, idx).sheet;
}

const reasonsOf = (sheet, tags) => {
	const {advantage, disadvantage} = rollReasons(sheet.rollMods, tags);
	return {advantage: advantage.map(one => one.name), disadvantage: disadvantage.map(one => one.name)};
};
const attackOf = (sheet, name) => sheet.attacks.find(attack => attack.name === name);

for (const [ruleset, {phb, dmg}] of RULESETS) {
	test(`armor without training and loud armor name themselves (${ruleset})`, opts, () => {
		const wizard = sheetOf(ruleset, {cls: "wizard", level: 1, items: [`plate armor|${phb}`]});
		const fighter = sheetOf(ruleset, {cls: "fighter", level: 1, items: [`plate armor|${phb}`]});
		assert.deepEqual(reasonsOf(wizard, d20Tags.save("dex")).disadvantage, ["Plate Armor"]);
		assert.deepEqual(reasonsOf(fighter, d20Tags.save("dex")).disadvantage, []);
		assert.deepEqual(reasonsOf(fighter, d20Tags.skill("stealth", "dex")).disadvantage, ["Plate Armor"]);
	});

	test(`a heavy weapon asks for the size in 2014 and for the score in 2024 (${ruleset})`, opts, () => {
		const weak = {...SCORES, str: 12};
		const notesOf = options => (attackOf(sheetOf(ruleset, {cls: "fighter", level: 1, items: [`greatsword|${phb}`], ...options}), "Greatsword").mods || [])
			.map(mod => mod.note);
		assert.deepEqual(notesOf({species: "halfling"}), ruleset === "2014" ? ["heavySize"] : []);
		assert.deepEqual(notesOf({base: weak}), ruleset === "2024" ? ["heavyStr"] : []);
	});

	test(`an immunity stops the condition and names the item (${ruleset})`, opts, () => {
		const poisoned = {conditions: [`poisoned|${phb}`]};
		const [without, withItem] = [[], [`periapt of proof against poison|${dmg}`]]
			.map(items => sheetOf(ruleset, {cls: "fighter", level: 1, items, state: poisoned}));
		assert.deepEqual(reasonsOf(without, d20Tags.attack("str")).disadvantage, ["Poisoned"]);
		assert.deepEqual(reasonsOf(withItem, d20Tags.attack("str")).disadvantage, []);
		assert.match(JSON.stringify(withItem.withoutEffect), /Poisoned.*Periapt of Proof against Poison/i);
	});

	test(`Petrified gives resistance and immunity with its name (${ruleset})`, opts, () => {
		const {defenseSources} = sheetOf(ruleset, {cls: "fighter", level: 1, state: {conditions: [`petrified|${phb}`]}});
		assert.match(JSON.stringify(defenseSources), /Petrified/);
	});

	test(`a level 18 Champion counts 18 as a 20 on death saves only in 2024 (${ruleset})`, opts, () => {
		const {deathSave} = sheetOf(ruleset, {cls: "fighter", level: 18, subclass: "champion"});
		assert.deepEqual([deathSave.critical.from, deathSave.critical.name], ruleset === "2024" ? [18, "Survivor"] : [20, null]);
	});

	test(`Brutal Critical adds dice only in 2014 (${ruleset})`, opts, () => {
		const extraOf = level => attackOf(sheetOf(ruleset, {cls: "barbarian", level, items: [`greataxe|${phb}`]}), "Greataxe").criticalDice || [];
		const countOf = level => extraOf(level).reduce((sum, {count}) => sum + count, 0);
		assert.deepEqual([8, 9, 13, 17].map(countOf), ruleset === "2014" ? [0, 1, 2, 3] : [0, 0, 0, 0]);
	});

	test(`Archdruid has Wild Shape without a limit only in 2014 (${ruleset})`, opts, () => {
		const druid = sheetOf(ruleset, {cls: "druid", level: 20});
		const {unlimited} = druid.resources.find(({name}) => name === "Wild Shape");
		assert.equal(Boolean(unlimited), ruleset === "2014");
	});

	test(`the Belt of Dwarvenkind gives darkvision to a human (${ruleset})`, opts, () => {
		const {senses} = sheetOf(ruleset, {cls: "fighter", level: 1, items: [`belt of dwarvenkind|${dmg}`]});
		assert.equal(senses.darkvision, 60);
	});
}

test("Armor of Vulnerability names itself as the reason", opts, () => {
	const {defenseSources} = sheetOf("2014", {cls: "fighter", level: 1, items: ["armor of vulnerability (piercing)|dmg"]});
	assert.deepEqual(Object.keys(defenseSources.vulnerable).sort(), ["bludgeoning", "slashing"]);
	assert.match(JSON.stringify(defenseSources.vulnerable), /Armor of Vulnerability/);
});
