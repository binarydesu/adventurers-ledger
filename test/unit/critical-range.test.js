// The number on the d20 that makes a critical hit: which attacks it counts for, and what gives it. The texts have the form of
// the books and of homebrew with other names.
import assert from "node:assert/strict";
import {test} from "node:test";
import {newState} from "../../shared/character.js";
import {criticalRangeOf} from "../../shared/engine/text-critical-range.js";
import {runKeeper} from "../helpers/keeper.mjs";

const both = (name, check) => {
	for (const ruleset of ["2014", "2024"]) test(`${name} (${ruleset})`, () => check(ruleset));
};
const AXE = {name: "Long Axe", type: "M", weapon: true, weaponCategory: "martial", property: ["2H"], dmg1: "1d12", dmgType: "S"};
const BOW = {name: "Long Bow", type: "R", weapon: true, weaponCategory: "martial", property: ["2H"], dmg1: "1d8", dmgType: "P", range: "150/600"};
const ON_19 = "score a critical hit on a roll of 19 or 20";
/** The lowest number for each attack: {"Long Axe": 19, ...}. */
const numbersOf = about => {
	const {attacks} = runKeeper({items: [AXE, BOW], ...about}).sheet;
	return Object.fromEntries(attacks.map(({name, critical}) => [name, critical?.from ?? 20]));
};

test("the forms of a sentence, and which attacks they name", () => {
	const words = text => criticalRangeOf(text)?.criticalFor?.words;
	assert.equal(words(`Your weapon attacks ${ON_19}`), "your weapon attacks");
	assert.equal(criticalRangeOf("Your weapon attacks score a critical hit on a roll of 18–20").criticalFrom, 18);
	assert.equal(criticalRangeOf("The whip scores a critical on a roll of 18, 19, or 20").criticalFrom, 18);
	assert.deepEqual(criticalRangeOf("Your critical hit range increases by 1"), {criticalLess: 1});
	assert.deepEqual(criticalRangeOf("The number needed to score a critical hit with this weapon is reduced by 1"), {criticalLess: 1, criticalFor: {isOwn: true}});
	for (const text of [
		"You score a critical hit on an attack roll d20 result of 19 or 20", "Your attack rolls score a critical hit on a 19 or 20",
	]) assert.deepEqual(criticalRangeOf(text), {criticalFrom: 19}, text);
	const own = {criticalFrom: 19, criticalFor: {isOwn: true}};
	for (const text of [
		`You gain a +3 bonus to attack rolls made with this weapon, and your attacks with this weapon ${ON_19}`,
		"The shears are a martial weapon that deals 1d12 slashing damage on a hit and scores a critical hit on a 19 or 20",
		"Attacks you make with this magic weapon score a critical hit at an increased range of 19-20 attack roll results",
		"Attacks with this weapon score a critical hit on a 19 or 20 unless it has a wider range",
		"You gain a +3 bonus to attack rolls made with this magic weapon and your attacks are considered a critical hit on a roll of 19-20",
	]) assert.deepEqual(criticalRangeOf(text), own, text);
	assert.deepEqual(criticalRangeOf("Your spell attack critical range increases by 1"), {criticalLess: 1, criticalFor: {words: "spell attack"}});
	assert.deepEqual(criticalRangeOf("You also expand your critical hit range by 1 for all weapon attacks"), {criticalLess: 1, criticalFor: {words: "all weapon attacks"}});
	for (const text of [`While raging, you have resistance to cold damage, and your weapon attacks ${ON_19}`, `The beast's attacks ${ON_19}`, `Your attack scores a critical hit on a roll of 18-20`, "Your weapon attacks score a critical hit on a roll of 7 or 20 on the d20"]) assert.equal(criticalRangeOf(text), null, text);
	// In homebrew, each of these speaks of one attack or of a time that the sentences before it name.
	for (const text of ["A 19 or 20 on an attack roll is now a critical hit", "Attack rolls of 19 and 20 are treated as critical hits", "A critical hit occurs on a roll of 19 or 20"]) assert.equal(criticalRangeOf(text), null, text);
	for (const text of [`Attack rolls against it ${ON_19}`, `Your attacks with a longbow ${ON_19}`, `Your weapon attacks against undead ${ON_19}`, "You score a critical hit on a 20", `A ${"your ".repeat(4000)}`]) {
		assert.equal(criticalRangeOf(text), null, text.slice(0, 80));
	}
});

both("a feature counts for the attacks that its text names, and the attack says why", ruleset => {
	assert.deepEqual(numbersOf({ruleset, features: [`Your melee weapon attacks ${ON_19}.`]}), {"Long Axe": 19, "Long Bow": 20, "Unarmed Strike": ruleset === "2014" ? 19 : 20});
	assert.deepEqual(numbersOf({ruleset, features: ["Your attack rolls with weapons and Unarmed Strikes can score a Critical Hit on a roll of 19 or 20 on the d20."]}), {"Long Axe": 19, "Long Bow": 19, "Unarmed Strike": 19});
	const {attacks, criticalFrom, spellCritical} = runKeeper({ruleset, items: [AXE], features: [{name: "Keen Eye", entries: [`Your weapon attacks ${ON_19}.`]}]}).sheet;
	assert.deepEqual([attacks[0].critical, criticalFrom, spellCritical], [{from: 19, reasons: ["Keen Eye"]}, 19, undefined]);
});

both("more damage of a critical hit is no limit for the sentence after it", ruleset => {
	const after = first => numbersOf({ruleset, features: [`${first} You score a critical hit on a die result 19 or 20.`]})["Long Bow"];
	assert.equal(after("Beginning at the 17th level, when you land a critical hit, the damage is tripled."), 19);
	assert.equal(after("When you land a critical hit, you enter a trance for 1 minute."), 20);
});

both("the better number counts, and what lowers the number comes on top", ruleset => {
	const features = [`Your weapon attacks ${ON_19}.`, "Your weapon attacks score a critical hit on a roll of 18-20.", {name: "Edge", entries: ["Your critical hit range increases by 1."]}];
	assert.equal(numbersOf({ruleset, features})["Long Axe"], 17);
	assert.equal(numbersOf({ruleset, features: [features[2]]})["Long Bow"], 19);
	assert.equal(runKeeper({ruleset, features: [features[2]]}).sheet.spellCritical.from, 19, "a text without a weapon counts for spells too");
});

both("a weapon counts only for itself, from its field or its text, and only in use", ruleset => {
	const field = {...AXE, name: "Keen Axe", critThreshold: 19};
	const text = {...BOW, name: "Sure Bow", entries: ["This weapon scores a critical hit on a roll of 19 or 20."]};
	const lower = {...AXE, name: "Thin Axe", entries: ["The number needed to score a critical hit with this weapon is reduced by 1."]};
	assert.deepEqual(numbersOf({ruleset, items: [field, text, lower, AXE]}), {"Keen Axe": 19, "Sure Bow": 19, "Thin Axe": 19, "Long Axe": 20, "Unarmed Strike": 20});
	const limited = {...AXE, name: "Fate Axe", critThreshold: 19, entries: [`Until the target finishes a long rest, attack rolls against it ${ON_19} on the d20.`]};
	assert.equal(numbersOf({ruleset, items: [limited]})["Fate Axe"], 20, "only against one target");
	const oath = {...AXE, name: "Oath Axe", critThreshold: 19, entries: ["Each axe was once a gift.", `The weapon ${ON_19.replace("score", "scores")} and when you hit a creature with the weapon, the target can't regain hit points until the start of your next turn.`]};
	assert.equal(numbersOf({ruleset, items: [oath]})["Oath Axe"], 19, "the time is for the hit points only");
	const off = {...field, reqAttune: true};
	assert.equal(numbersOf({ruleset, items: [off], char: {inventory: [{id: "i0", ref: "keen axe|hb", qty: 1, equipped: true, attuned: false}]}})["Keen Axe"], 20);
});

both("an item that is no weapon counts for the attacks in its text", ruleset => {
	const bib = {name: "Red Bib", wondrous: true, critThreshold: 19, entries: [`While you wear this bib, your weapon attacks that deal slashing damage ${ON_19} on the d20.`]};
	assert.deepEqual(numbersOf({ruleset, items: [AXE, BOW, bib]}), {"Long Axe": 19, "Long Bow": 20, "Unarmed Strike": 20});
});

both("a range that counts only in a state counts while the state is on", ruleset => {
	const fury = {name: "Fury", entries: ["As a bonus action, you enter a fury for 1 minute. While your fury is active, you gain the following benefits:", {type: "list", items: [`Your weapon attacks ${ON_19}.`]}]};
	const at = modes => numbersOf({ruleset, features: [fury], char: {state: {...newState(), modes}}})["Long Axe"];
	assert.deepEqual([at({}), at({"state-fury": "on"})], [20, 19]);
});

both("a number that comes at a later level waits for it", ruleset => {
	assert.equal(numbersOf({ruleset, features: [`At 15th level, your weapon attacks ${ON_19}.`]})["Long Axe"], 20);
});
