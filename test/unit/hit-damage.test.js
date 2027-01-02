// The extra damage that the text of a feature gives a hit, and the dice with a name of their own. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {evaluate} from "../../shared/engine/evaluate.js";
import {createTextCheck} from "../../shared/engine/only-text.js";
import {keeperCase, runKeeper} from "../helpers/keeper.mjs";

const BOTH = ["2014", "2024"];
const ABILITIES = {method: "manual", base: {str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 16}};
const damageOf = (features, more = {}) => runKeeper({features, ...more, char: {abilities: ABILITIES, ...more.char}}).sheet.hitDamage;
/** The rolls of one feature as text: "1d8 fire". */
const rolls = (text, more) => damageOf([text], more).flatMap(one => one.rolls.map(({value, types}) => [value, types.join("/")].filter(Boolean).join(" ")));

const ONCE = "Once on each of your turns when you hit a creature with a weapon attack, you can cause the attack to deal an extra 1d8 radiant damage.";

for (const ruleset of BOTH) {
	test(`${ruleset}: the extra dice of a hit are on the sheet, with the type and how often they count`, () => {
		const [one, ...more] = damageOf([{name: "Oak Strike", entries: [ONCE]}], {ruleset});
		assert.deepEqual(more, []);
		assert.deepEqual(one, {id: "hit:oak-strike", name: "Oak Strike", rolls: [{value: "1d8", types: ["radiant"], dice: true}], isOnce: true, isInRow: false});
		assert.deepEqual(rolls("When you hit a creature with a weapon, the target takes an extra 1d6 Cold, Fire, or Lightning damage (your choice).", {ruleset}), ["1d6 cold/fire/lightning"]);
	});

	test(`${ruleset}: the bite of a companion is no hit of the character`, () => {
		assert.deepEqual(rolls("The bear's Bite attack deals an extra 1d8 damage.", {ruleset}), []);
		assert.deepEqual(rolls("The wielder's melee attacks deal an extra 1d8 cold damage.", {ruleset}), ["1d8 cold"]);
	});

	test(`${ruleset}: the dice grow with the class, in each way that the books write it`, () => {
		const at = (text, level) => rolls(`${ONCE} ${text}`, {ruleset, level})[0];
		for (const text of [
			"When you reach 5th level, the extra damage increases to 2d8.",
			"The extra damage increases to 2d8 when you reach Keeper level 5.",
			"The extra damage increases when you reach certain levels in this class: to 2d8 at 5th level.",
			"The extra damage increases when you reach Keeper levels 5 (2d8) and 9 (3d8).",
		]) assert.deepEqual([4, 5].map(level => at(text, level)), ["1d8 radiant", "2d8 radiant"], text);
		assert.equal(at("The extra damage increases when you reach Keeper levels 5 (2d8) and 9 (3d8).", 9), "3d8 radiant");
	});

	test(`${ruleset}: a later feature can raise the dice of an earlier one`, () => {
		const features = [{name: "Oak Strike", entries: [ONCE]}, {name: "Better Strike", entries: ["The extra damage of your Oak Strike increases to 2d8."]}];
		assert.deepEqual(damageOf(features, {ruleset}).map(one => [one.name, one.rolls[0].value]), [["Oak Strike", "2d8"]]);
	});

	test(`${ruleset}: an amount of the character is a number`, () => {
		for (const [text, value] of [
			["When you hit a creature, you can deal extra damage to the target equal to your proficiency bonus.", "+3"],
			["Once per turn, you can add your Charisma modifier to one damage roll of a spell.", "+3"],
			["When you hit, you can deal extra necrotic damage to the target. The damage equals 5 + twice your keeper level.", "+17 necrotic"],
			["You gain a bonus to damage rolls against the cursed target. The bonus equals your proficiency bonus.", "+3"],
			["You gain a +5 bonus to the attack's damage roll.", "+5"],
			["When you hit with an Unarmed Strike, the attack deals additional damage equal to your proficiency bonus.", "+3"],
			["For 1 minute, you gain a bonus to damage rolls equal to your Charisma modifier (minimum of +1).", "+3"],
			["When you or an ally hits the target, the attack deals extra Radiant damage equal to your Keeper level.", "+6 radiant"],
		]) assert.deepEqual(rolls(text, {ruleset}), [value], text);
	});

	test(`${ruleset}: homebrew has other words for extra dice`, () => {
		for (const [text, value] of [
			["When you hit, the target takes an additional 1d10 points of poison damage.", "1d10 poison"],
			["On a hit, you deal an additional 1d8 as radiant damage.", "1d8 radiant"],
			["You and your allies deal an extra 1d4 damage while in your aura.", "1d4"],
			["You gain a 1d12 bonus to damage rolls.", "1d12"],
		]) assert.deepEqual(rolls(text, {ruleset}), [value], text);
	});

	test(`${ruleset}: a number of dice can come from the character`, () => {
		for (const [text, value] of [
			["You deal extra damage to the first target you hit. To determine the extra damage, roll a number of d6s equal to your proficiency bonus.", "3d6"],
			["You can roll a number of d4s equal to your proficiency bonus. You deal extra necrotic damage to the creature equal to the total rolled.", "3d4 necrotic"],
			["If the attack hits, you roll a d8 and add the number rolled as a bonus to the attack's damage roll.", "1d8"],
			["Once per turn, roll 1d6. You gain a bonus equal to the number rolled to one of the spell's damage rolls.", "1d6"],
			["You can add 1d6 to one damage roll of the spell.", "1d6"],
		]) assert.deepEqual(rolls(text, {ruleset}), [value], text);
	});

	test(`${ruleset}: damage of somebody else, damage that you take and the ability of an attack are no extra damage`, () => {
		for (const text of [
			"The beast deals an extra 1d8 force damage when it hits.",
			"Your companion's attacks deal an extra 1d6 damage.",
			"If you fail, you take an extra 1d6 fire damage.",
			"You add your Charisma modifier to the attack and damage rolls of this weapon.",
			"You can add your Charisma modifier instead of Strength to the damage roll.",
			"You gain a +2 bonus to damage rolls with that weapon.",
			"The attack deals an extra 1d6 damage for each ally within 5 feet.",
		]) assert.deepEqual(rolls(text, {ruleset}), [], text);
	});

	test(`${ruleset}: dice with a name are beside the class dice and grow`, () => {
		const features = [
			{name: "Oak Arts", entries: ["You have four Oak Might Dice, which are d8s."]},
			{name: "Better Arts", level: 10, entries: ["Your Oak Might Dice turn into d10s."]},
		];
		const at = level => runKeeper({features, level, ruleset}).sheet.classDice.map(({name, value}) => `${name} ${value}`);
		assert.deepEqual([at(6), at(10)], [["Oak Might Die 1d8"], ["Oak Might Die 1d10"]]);
	});

	test(`${ruleset}: the check for texts finds the extra damage on the sheet, and a die that the text uses`, () => {
		const features = [
			{name: "Oak Arts", entries: ["You have four Oak Might Dice, which are d8s."]},
			{name: "Oak Strike", entries: [ONCE]},
			{name: "Oak Push", entries: ["When you hit, you can expend one Oak Might Die and add it to the attack's damage roll."]},
			{name: "Call Help", entries: ["The ally deals an extra 1d6 damage."]},
		];
		const {char, idx} = keeperCase({features, ruleset});
		const check = createTextCheck(char, idx);
		const open = evaluate(char, idx).features.filter(feature => check.kindsOf(feature).includes("damage")).map(({name}) => name);
		assert.deepEqual(open, ["Call Help"]);
	});
}

test("extra damage for each level of a slot uses the slots of Pact Magic, or the lowest slot without them", () => {
	assert.deepEqual(rolls("When you hit, you can expend a spell slot to deal an extra 1d8 force damage to the target, plus another 1d8 per level of the spell slot."), ["2d8 force"]);
});

for (const ruleset of BOTH) {
	test(`${ruleset}: a fixed number of extra damage is on the sheet too`, () => {
		assert.deepEqual(rolls("When you hit a creature with a weapon, the target takes an extra 7 slashing damage.", {ruleset}), ["+7 slashing"]);
	});
}
