// The Hit Dice that a spell rolls, with the largest Hit Die of the character. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {spellRolls} from "../../shared/engine/casting.js";
import {spellValues} from "../../shared/engine/actions.js";

const HIT_DICE = {d6: 3, d10: 2};
const spell = (entries, higher, level = 1) => ({
	name: "Oak Blood", source: "TST", level, entries: [entries].flat(), ...(higher ? {entriesHigherLevel: [{type: "entries", entries: [higher]}]} : {}),
});
const cast = (one, more = {}) => spellRolls(one, {slotLevel: one.level, characterLevel: 5, abilityMod: 3, hitDice: HIT_DICE, ...more}).rolls
	.map(({kind, expression, type}) => [kind, expression, type]);

test("a spell rolls the Hit Dice of the character, with both wordings of the rules", () => {
	const wordings = [
		["2014", "Expend and roll one Hit Die. You regain a number of hit points equal to the number rolled plus your spellcasting ability modifier."],
		["2024", "Roll one of your unexpended {@variantrule Hit Point Dice|TST}, and regain a number of {@variantrule Hit Points|TST} equal to the roll's total plus your spellcasting ability modifier."],
	];
	for (const [rules, text] of wordings) assert.deepEqual(cast(spell(text)), [["heal", "1d10+3", null]], rules);
});

test("the roll can be damage or temporary hit points, and the text names the number first", () => {
	assert.deepEqual(cast(spell("You must expend three Hit Dice or the spell fails. The target takes Necrotic damage equal to a roll of the Hit Dice expended on the spell.")),
		[["damage", "3d10", "necrotic"]]);
	assert.deepEqual(cast(spell("You must expend two Hit Point Dice or the spell fails. Roll the expended Hit Point Dice, and the target gains a number of Temporary Hit Points equal to the roll's total.")),
		[["temporary", "2d10", null]]);
	assert.deepEqual(cast(spell("Roll one or two of your unexpended Hit Point Dice, and regain a number of Hit Points equal to the roll's total.")), [["heal", "1d10", null], ["heal", "2d10", null]]);
	assert.deepEqual(cast(spell("You must expend one Hit Die. Roll the Hit Die twice, and regain a number of Hit Points equal to the added roll.")), [["heal", "2d10", null]]);
});

test("a higher slot or a higher level adds dice", () => {
	const heals = "Expend and roll one Hit Die. You regain a number of hit points equal to the number rolled.";
	const grows = spell(heals, "You can expend one additional Hit Die for each slot level above 1st.");
	assert.deepEqual(cast(grows, {slotLevel: 3}), [["heal", "3d10", null]]);
	const cantrip = spell(heals, "You can expend and roll an additional Hit Die when you reach levels 5 (2 total), 11 (3 total), and 17 (4 total).", 0);
	assert.deepEqual([4, 5, 11].map(characterLevel => cast(cantrip, {characterLevel})[0][1]), ["1d10", "2d10", "3d10"]);
	assert.deepEqual(cast(spell(heals, "The duration doubles for each slot level above 1st."), {slotLevel: 3}), [["heal", "1d10", null]]);
});

test("the Hit Dice of another creature, and a character without Hit Dice, give no roll", () => {
	assert.deepEqual(cast(spell("The target must expend and roll a Hit Die. It takes poison damage equal to the number rolled.")), []);
	assert.deepEqual(cast(spell("Expend and roll one Hit Die. You regain a number of hit points equal to the number rolled."), {hitDice: null}), []);
});

test("the action list has the roll too", () => {
	const one = spell("Expend and roll one Hit Die. You regain a number of hit points equal to the number rolled.");
	assert.equal(spellValues(one, {}, {hitDice: HIT_DICE}).rolls[0].expression, "1d10");
});
