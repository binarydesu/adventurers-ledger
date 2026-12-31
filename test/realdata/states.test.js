// The states of the features and the effects of the spells, on real data: the switches that the sheet offers, and the
// values that they give. The numbers have room for another version of the data.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {offeredSpellEffects} from "../../shared/engine/spell-effects.js";
import {newCharacter, newState} from "../../shared/character.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
const BASE = {str: 16, dex: 14, con: 14, int: 16, wis: 14, cha: 14};

let idx;
test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

/** The sheet of a character with one class. `on` are its switches, and `effects` the spells on it. */
function sheetOf (ruleset, cls, level, subclass = null, {on = {}, effects = {}} = {}) {
	const char = {
		...newCharacter({ruleset}), abilities: {method: "manual", base: BASE}, levels: Array.from({length: level}, () => ({class: cls, hp: null})),
		subclasses: subclass ? {[cls]: `${cls}|${subclass}`} : {}, state: {...newState(), modes: on, spellEffects: effects},
	};
	return evaluate(char, idx).sheet;
}
const unarmed = sheet => sheet.attacks.find(a => a.unarmed).damage;

test("a rage gives resistances and damage in both rules", opts, () => {
	for (const [ruleset, cls, sub] of [["2014", "barbarian|phb", "totem warrior|phb"], ["2024", "barbarian|xphb", "wild heart|xphb"]]) {
		const off = sheetOf(ruleset, cls, 6, sub);
		const on = sheetOf(ruleset, cls, 6, sub, {on: {"state-rage": "on"}});
		assert.deepEqual([off.resist, on.resist], [[], ["bludgeoning", "piercing", "slashing"]], ruleset);
		assert.deepEqual([unarmed(off), unarmed(on)], ["4", "6"], ruleset);
	}
	const bear = sheetOf("2024", "barbarian|xphb", 6, "wild heart|xphb", {on: {"state-rage": "on", "pick-rage-of-the-wilds": "bear"}});
	assert.ok(bear.resist.includes("all damage except force, necrotic, psychic, radiant"), bear.resist.join());
});

test("a bladesong counts the Intelligence modifier in the armor class", opts, () => {
	const [off, on] = [{}, {"state-bladesong": "on"}].map(switches => sheetOf("2014", "wizard|phb", 6, "bladesinging|tce", {on: switches}));
	assert.deepEqual([on.ac.value - off.ac.value, on.speed.walk - off.speed.walk], [3, 10]);
});

test("a feature lets weapons attack with another ability, all of a kind or the one that the player picks", opts, () => {
	const abilities = {method: "manual", base: {...BASE, str: 8, dex: 10, int: 18, cha: 18}};
	const abilityOf = (ruleset, cls, sub, more, weapon) => {
		const char = {...newCharacter({ruleset}), abilities, levels: Array.from({length: 5}, () => ({class: cls, hp: null})), subclasses: sub ? {[cls]: `${cls}|${sub}`} : {},
			inventory: [{id: "w", ref: weapon, qty: 1, equipped: true, attuned: true}], pools: more.pools || {}, state: {...newState(), modes: more.on || {}}};
		const [{ability, toHit}] = evaluate(char, idx).sheet.attacks;
		return [ability, toHit];
	};
	const pact = {pools: {"extra:options": ["pact of the blade|xphb"]}};
	assert.deepEqual(abilityOf("2014", "warlock|phb", "hexblade|xge", {on: {"state-hex-warrior": "w"}}, "quarterstaff|phb"), ["cha", 7]);
	assert.deepEqual(abilityOf("2014", "warlock|phb", "hexblade|xge", {}, "quarterstaff|phb"), ["str", 2]);
	assert.deepEqual(abilityOf("2024", "warlock|xphb", null, {...pact, on: {"state-pact-of-the-blade": "w"}}, "greatsword|xphb"), ["cha", 7]);
	assert.deepEqual(abilityOf("2014", "artificer|tce", "battle smith|tce", {}, "staff of the adder|dmg")[0], "int");
	assert.deepEqual(abilityOf("2014", "artificer|tce", "battle smith|tce", {}, "quarterstaff|phb")[0], "str");
	assert.deepEqual(abilityOf("2024", "wizard|xphb", "bladesinger|frhof", {on: {"state-bladesong": "on"}}, "quarterstaff|xphb"), ["int", 7]);
});

test("a pick at a rest gives the resistance in both rules", opts, () => {
	for (const [ruleset, cls, sub] of [["2014", "warlock|phb", "fiend|phb"], ["2024", "warlock|xphb", "fiend|xphb"]]) {
		assert.deepEqual(sheetOf(ruleset, cls, 10, sub, {on: {"state-fiendish-resilience": "cold"}}).resist, ["cold"], ruleset);
	}
});

test("the list of effects has the spells of the right version, and they change the sheet", opts, () => {
	for (const [ruleset, source] of [["2014", "phb"], ["2024", "xphb"]]) {
		const rows = offeredSpellEffects(idx, ruleset);
		assert.ok(rows.length >= 85, `${ruleset}: ${rows.length}`);
		for (const name of ["Haste", "Barkskin", "Mage Armor", "Stoneskin", "Longstrider", "Fly", "Protection from Energy", "Aid"]) {
			assert.equal(rows.find(row => row.name === name)?.key, `${name.toLowerCase()}|${source}`);
		}
		const withSpell = (...keys) => sheetOf(ruleset, `wizard|${source}`, 5, null, {effects: Object.fromEntries(keys.map(key => [`${key}|${source}`, {}]))});
		const [none, haste] = [withSpell(), withSpell("haste")];
		assert.deepEqual([haste.ac.value - none.ac.value, haste.speed.walk], [2, none.speed.walk * 2], ruleset);
		assert.equal(withSpell("fly").speed.fly, 60, ruleset);
	}
});

/** Spells of the books with an effect in each version of the rules. A shorter list means that a table or a reader lost one. */
const IN_BOTH = [
	"Aid", "Aura of Purity", "Barkskin", "Beacon of Hope", "Bestow Curse", "Elemental Weapon", "Enhance Ability", "Enlarge/Reduce", "Glibness", "Haste", "Heat Metal",
	"Hex", "Hunter's Mark", "Mage Armor", "Magic Weapon", "Raise Dead", "Shillelagh", "Slow", "Spirit Guardians", "Warding Bond",
];

test("the spells of the books that change numbers have an effect, and the others have none", opts, () => {
	for (const ruleset of ["2014", "2024"]) {
		const names = new Set(offeredSpellEffects(idx, ruleset).map(({name}) => name));
		for (const name of IN_BOTH) assert.ok(names.has(name), `${ruleset}: ${name}`);
		// A condition, a roll of an enemy, one hit, another form and temporary hit points are no effects.
		for (const name of ["Invisibility", "Blur", "Faerie Fire", "Thunderous Smite", "Polymorph", "False Life"]) assert.ok(!names.has(name), `${ruleset}: ${name}`);
	}
	// The Resistance of the 2024 rules reduces damage, and the one of the 2014 rules adds a die to a save.
	const has = ruleset => offeredSpellEffects(idx, ruleset).some(({name}) => name === "Resistance");
	assert.deepEqual([has("2014"), has("2024")], [true, false]);
});

test("advantage of a species or a class counts in the rolls, or stands in the notes", opts, () => {
	for (const [ruleset, cls] of [["2014", "barbarian|phb"], ["2024", "barbarian|xphb"]]) {
		const {rollMods} = sheetOf(ruleset, cls, 7);
		assert.ok(rollMods.some(({targets, mode}) => mode === "advantage" && targets.includes("initiative")), ruleset);
	}
	for (const [ruleset, source, level] of [["2014", "phb", 11], ["2024", "xphb", 7]]) {
		const notes = sheetOf(ruleset, `rogue|${source}`, level).rollNotes;
		assert.deepEqual(notes.filter(({kind}) => kind === "lowest").map(({name, value}) => [name, value]), [["Reliable Talent", 10]], ruleset);
	}
});
