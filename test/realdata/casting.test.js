// The dice and the ritual rules of casting, against a real 5etools copy.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {validateCharacter} from "../../shared/character.js";
import {spellRolls} from "../../shared/engine/casting.js";
import {allowsSlots} from "../../shared/engine/spell-list.js";
import {parseDice} from "../../shared/dice.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let idx;

test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

const dice = (key, options) => spellRolls(idx.spells.get(key), options).rolls.map(r => r.expression);

test("known spells scale as their texts say", opts, () => {
	assert.deepEqual(dice("fireball|xphb", {slotLevel: 3}), ["8d6"]);
	assert.deepEqual(dice("fireball|xphb", {slotLevel: 5}), ["10d6"]);
	assert.deepEqual(dice("cure wounds|xphb", {slotLevel: 3, abilityMod: 3}), ["6d8+3"]);
	assert.deepEqual(dice("healing word|xphb", {slotLevel: 2, abilityMod: 4}), ["4d4+4"]);
	assert.deepEqual(dice("cure wounds|phb", {slotLevel: 2, abilityMod: 2}), ["2d8+2"]);
	assert.deepEqual(dice("fire bolt|xphb", {characterLevel: 4}), ["1d10"]);
	assert.deepEqual(dice("fire bolt|xphb", {characterLevel: 11}), ["3d10"]);
	assert.deepEqual(dice("toll the dead|xphb", {characterLevel: 5}), ["2d8", "2d12"]);
	assert.deepEqual(dice("spiritual weapon|phb", {slotLevel: 3, abilityMod: 3}), ["1d8+3"]);
	assert.deepEqual(dice("spiritual weapon|phb", {slotLevel: 4, abilityMod: 3}), ["2d8+3"]);
	assert.equal(spellRolls(idx.spells.get("magic missile|xphb"), {slotLevel: 3}).higher, true);
	assert.equal(spellRolls(idx.spells.get("cure wounds|xphb"), {slotLevel: 1, abilityMod: 3}).rolls[0].kind, "heal");
});

test("every spell gives rolls that the roller reads, at every slot level", opts, () => {
	let withDice = 0;
	for (const spell of idx.spells.values()) {
		const levels = spell.level ? Array.from({length: 10 - spell.level}, (_, i) => spell.level + i) : [0];
		for (const slotLevel of levels) {
			for (const characterLevel of spell.level ? [5] : [1, 5, 11, 17, 20]) {
				const {rolls} = spellRolls(spell, {slotLevel, characterLevel, abilityMod: -1});
				for (const roll of rolls) assert.doesNotThrow(() => parseDice(roll.expression), `${spell.name} ${slotLevel}: ${roll.expression}`);
				if (slotLevel === spell.level && rolls.length) withDice++;
			}
		}
	}
	assert.ok(withDice > 300, String(withDice));
});

test("who casts rituals, and how", opts, () => {
	const block = (ruleset, cls) => {
		const abilities = {method: "manual", base: {str: 14, dex: 14, con: 14, int: 16, wis: 16, cha: 16}};
		const char = validateCharacter({ruleset, abilities, species: {key: null}, background: {key: null}, choices: {}, pools: {}, inventory: [], levels: Array.from({length: 5}, () => ({class: cls}))});
		return evaluate(char, idx).sheet.spellcasting.classes[0];
	};
	assert.equal(block("2014", "wizard|phb").ritual, "book");
	assert.equal(block("2014", "cleric|phb").ritual, "listed");
	assert.equal(block("2014", "bard|phb").ritual, "listed");
	assert.equal(block("2014", "sorcerer|phb").ritual, null);
	assert.equal(block("2014", "paladin|phb").ritual, null);
	assert.equal(block("2024", "wizard|xphb").ritual, "book");
	assert.equal(block("2024", "cleric|xphb").ritual, "listed");
});

test("the spells of a species or a feat work with spell slots where the text says so", opts, () => {
	const species = key => allowsSlots(idx.races.get(key).entries);
	const feat = key => allowsSlots(idx.feats.get(key).entries);
	assert.equal(species("tiefling; infernal legacy|xphb"), true);
	assert.equal(species("gnome; forest gnome lineage|xphb"), true);
	assert.equal(species("tiefling|phb"), false);
	assert.equal(feat("fey-touched|xphb"), true);
	assert.equal(feat("fey touched|tce"), true);
	assert.equal(feat("telepathic|tce"), true);
	assert.equal(feat("drow high magic|xge"), false);
});
