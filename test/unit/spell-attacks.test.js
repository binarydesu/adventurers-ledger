// The spell attacks that stand only in the text of a feature. All names and texts are invented.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {readSpellAttack} from "../../shared/engine/spell-attacks.js";
import {newCharacter} from "../../shared/character.js";

const facts = (...lines) => {
	const attack = readSpellAttack(lines);
	return attack && [attack.die, attack.type, attack.feet, attack.isRanged, attack.ability, attack.damageAbility];
};

test("the forms of a spell attack", () => {
	assert.deepEqual(facts("As a bonus action, you can make a ranged spell attack, hurling a spark that targets one creature within 60 feet of you.", "On a hit, the attack deals radiant damage equal to 1d8 + your Wisdom modifier."), ["1d8", "radiant", 60, true, "wis", "wis"]);
	assert.deepEqual(facts("Make a ranged spell attack against a target you can see within 30 feet.", "On a hit, the target takes 2d6 cold damage."), ["2d6", "cold", 30, true, null, null]);
	assert.deepEqual(facts("You can make a melee spell attack against a creature, dealing 1d10 fire damage on a hit."), ["1d10", "fire", 5, false, null, null]);
	assert.deepEqual(facts("You can make a ranged spell attack with a range of 90 feet.", "Constitution is your spellcasting ability for it.", "It deals 1d6 + your spellcasting ability modifier acid damage."), ["1d6", "acid", 90, true, "con", "spellcasting"]);
});

test("a spell attack that is not clear gives nothing", () => {
	const hit = "On a hit, the target takes 1d8 cold damage.";
	const isNone = [
		["When you make a ranged spell attack against a creature within 60 feet of you, you can glow.", hit],
		["You can command the spirit to make a ranged spell attack against a creature within 60 feet of you.", hit],
		["You can make a ranged spell attack against a creature within 60 feet of the lamp.", hit],
		["You can make a ranged spell attack.", hit],
		["You can make a ranged spell attack against a creature within 60 feet of you.", "On a hit, it is blind."],
		["You can make a ranged spell attack against a creature within 60 feet of you.", "On a hit, it takes 1d8 cold damage plus 1d8 fire damage."],
		["You can make a ranged spell attack against a creature within 60 feet of you.", hit, "The damage increases to 2d8, 3d8 and 4d8 at 5th level."],
	];
	for (const lines of isNone) assert.equal(facts(...lines), null, lines.join(" "));
});

test("the die grows with the level", () => {
	const laterOf = text => readSpellAttack(["You can make a ranged spell attack against a creature within 60 feet of you.", "On a hit, it takes 1d8 cold damage.", text]).later.map(({level, die}) => [level, die]);
	const grown = [[5, "2d8"], [11, "3d8"]];
	assert.deepEqual(laterOf("This damage increases by 1d8 when you reach 5th level (2d8) and 11th level (3d8)."), grown);
	assert.deepEqual(laterOf("The damage increases by 1d8 when you reach levels 5 (2d8) and 11 (3d8)."), grown);
	assert.deepEqual(laterOf("The damage increases by 1d8 at 5th and 11th level."), grown);
	assert.deepEqual(laterOf("The damage increases by 1d8 for each slot level above 1st."), []);
});

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

/** The sheet of a character with this text in a feat, or in a feature of its class. */
function sheetWith (ruleset, entries, {later = []} = {}) {
	const source = "HB";
	const feats = new Map(idx.feats).set("spark|hb", {name: "Spark", source, category: "O", entries}).set("bright|hb", {name: "Bright", source, category: "O", entries: later});
	return evaluate({
		...newCharacter({ruleset, name: "Test"}), abilities: {method: "manual", base: {str: 10, dex: 12, con: 10, int: 10, wis: 16, cha: 10}},
		levels: Array(5).fill({class: "fighter|tst", hp: null}), pools: {"extra:feats": ["spark|hb", "bright|hb"]},
	}, {...idx, feats}).sheet;
}
const SPARK = ["As a bonus action, you can make a ranged spell attack against one creature within 60 feet of you. On a hit, the attack deals radiant damage equal to {@damage 1d8} + your Wisdom modifier."];

test("the row of the feature has the values of its spell attack, for both rules", () => {
	for (const ruleset of ["2014", "2024"]) {
		const {actions, attacks} = sheetWith(ruleset, SPARK);
		const rows = actions.rows.filter(row => row.name === "Spark");
		assert.deepEqual(rows.map(({type, attack}) => [type, attack?.toHit, attack?.damage, attack?.damageType, attack?.range]), [["bonus", 6, "1d8+3", "radiant", "60"]], ruleset);
		assert.equal(attacks.find(a => a.name === "Spark").inRow, true, "it has no second row among the weapons");
	}
});

test("a spell attack with an action stands in the row of its feature", () => {
	const {actions} = sheetWith("2024", ["As a Magic action, you make a ranged spell attack against one creature within 60 feet of you."]);
	assert.equal(actions.rows.find(row => row.name === "Spark")?.attack, undefined, "no damage, no values");
	const text = SPARK[0].replace("As a bonus action", "As an action");
	const [row] = sheetWith("2024", [text]).actions.rows.filter(r => r.name === "Spark");
	assert.deepEqual([row.type, row.attack.damage], ["action", "1d8+3"]);
});

test("a later feature can give the attack a better die, and a text without an ability gives no attack", () => {
	const {attacks} = sheetWith("2014", SPARK, {later: ["The {@dice 1d8} of the Spark and the Lamp becomes {@dice 2d8}."]});
	assert.equal(attacks.find(a => a.name === "Spark").damage, "2d8+3");
	const unclear = sheetWith("2014", ["You can use a bonus action to make a ranged spell attack against a creature within 60 feet of you. On a hit, it takes {@damage 1d8} cold damage."]);
	assert.equal(unclear.attacks.some(a => a.name === "Spark"), false);
});
