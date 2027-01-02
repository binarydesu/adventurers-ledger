// The number of uses that depends on a value of the character, and the uses that grow. All texts are invented, and only
// their form counts.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";

const both = (name, run) => ["2014", "2024"].forEach(ruleset => test(`${name} (${ruleset})`, () => run(ruleset)));
const named = (name, ...entries) => ({name, entries});
/** The character has Strength 14, Dexterity 10, Wisdom 12 and Charisma 16. */
const ABILITIES = {method: "manual", base: {str: 14, dex: 10, con: 10, int: 8, wis: 12, cha: 16}};
const counters = (ruleset, features, {char = {}, ...more} = {}) => runKeeper({ruleset, features, char: {abilities: ABILITIES, ...char}, ...more})
	.sheet.resources.map(({name, max, recharge}) => `${name} ${max}/${recharge}`);

const BACK = "you regain all expended uses when you finish a long rest";
const AGAIN = "until you finish a long rest";
const times = amount => `You can use this feature a number of times equal to ${amount}, and ${BACK}.`;

both("the number comes from a value of the character", ruleset => {
	const cls = {spellcastingAbility: "wis"};
	for (const [amount, count] of [
		["your proficiency bonus plus your Charisma modifier", 6],
		["your Strength or Dexterity modifier (minimum of once)", 2],
		["your spellcasting ability modifier (minimum of once)", 1],
	]) assert.deepEqual(counters(ruleset, [named("Glow", times(amount))], {cls, level: 5}), [`Glow ${count}/long`], amount);
});

both("a number that needs a stage counts the highest stage of this transformation", ruleset => {
	const option = (name, stage, whose, ...entries) => ({name, source: "HB", featureType: ["ZZ"], prerequisite: [{other: `Stage ${stage} of the {@charoption ${whose}|HB|${whose} Transformation}`}], entries});
	const change = data => data.optionalfeature.push(
		option("Glow", 1, "Moth", times("your Transformation stage")), option("Wings", 3, "Moth", "You have wings."), option("Scales", 4, "Newt", "You have scales."));
	const picks = (...names) => counters(ruleset, ["Nothing."], {
		cls: {optionalfeatureProgression: [{name: "Gifts", featureType: ["ZZ"], progression: {1: 3}}]}, change,
		char: {pools: {"opt:keeper|hb:gifts": names.map(name => `${name}|hb`)}},
	});
	assert.deepEqual(picks("glow"), ["Glow 1/long"]);
	assert.deepEqual(picks("glow", "wings", "scales"), ["Glow 3/long"]);
});

both("more uses at the levels that a text lists", ruleset => {
	const at = (level, ...entries) => counters(ruleset, [named("Glow", ...entries)], {level})[0];
	const list = "You have two uses of this feature, and you gain an additional use when you reach certain levels in this class: 11th level (three uses) and 17th level (four uses).";
	assert.deepEqual([5, 11, 17].map(level => at(level, list, "You regain all expended uses when you finish a long rest.")), [2, 3, 4].map(n => `Glow ${n}/long`));
	const another = ["You can use this feature twice per long rest.", "When you reach keeper level 15, you gain another use of this feature."];
	assert.deepEqual([14, 15].map(level => at(level, ...another)), ["Glow 2/long", "Glow 3/long"]);
});

both("a later feature gives more uses with another rest", ruleset => {
	const first = named("Glow", `Once you use this feature, you can't use it again ${AGAIN}.`);
	const more = text => counters(ruleset, [first, named("Bright Mind", text)]);
	assert.deepEqual(more("You can use your Glow twice, regaining all expended uses when you finish a short or long rest."), ["Glow 2/short"]);
	assert.deepEqual(more("You can use your Glow three times, regaining one use when you finish a short rest and all uses when you finish a long rest."), ["Glow 3/short1"]);
});

both("what only a second pick gives does not count", ruleset => {
	const glow = named("Glow", "You can use this trait once per long rest.", "If you take this trait twice, you can use it three times per long rest.");
	assert.deepEqual(counters(ruleset, [glow]), ["Glow 1/long"]);
});

both("a text with a missing period still has its counter", ruleset => {
	for (const text of [`You shine You can't use this feature again ${AGAIN}.`, `You shine Once you use this feature, you can't use it again ${AGAIN}.`])
		assert.deepEqual(counters(ruleset, [named("Glow", text)]), ["Glow 1/long"], text);
});

both("one use in more words", ruleset => {
	for (const text of [
		"You can use this feature once, and you regain it when you finish a long rest.",
		`You can sing. Once you score a critical hit this way, you can't do so again ${AGAIN}.`,
	]) assert.deepEqual(counters(ruleset, [named("Glow", text)]), ["Glow 1/long"], text);
});

both("a pool grows by more than one and names its dice later", ruleset => {
	const back = name => `You regain your expended ${name} when you finish a short rest.`;
	const points = named("Tricks", "You have four moth points and can spend the points on tricks.", back("moth points"), "You gain two additional moth points at 13th level.");
	assert.deepEqual([5, 13].map(level => counters(ruleset, [points], {level})[0]), ["Moth Points 4/short", "Moth Points 6/short"]);
	const dice = named("Tricks", "You have a pool of four d6s that you spend to fly, which are called moth dice.", back("moth dice"),
		"You gain an additional d6 for your moth dice pool at certain levels in this class: 7th level (5d6), and 10th level (6d6).");
	assert.deepEqual([5, 7, 10].map(level => counters(ruleset, [dice], {level})[0]), [4, 5, 6].map(n => `Moth Dice ${n}/short`));
	assert.deepEqual(counters(ruleset, [named("Tricks", "You regain all expended dice when you finish a long rest.")]), [], "these dice have no number");
});
