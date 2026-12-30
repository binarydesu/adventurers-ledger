// An attack whose damage counts only under a condition has no row, and the player reads that under "Not applied by the
// app". All names and texts are invented.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {featureWeapons} from "../../shared/engine/feature-weapons.js";
import {naturalWeapons} from "../../shared/engine/natural-weapons.js";
import {newCharacter} from "../../shared/character.js";
import en from "../../client/src/i18n/en.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

/** The names of the attacks, and the features that the app does not apply, of a character with a feat that has this text. */
function sheetWith (text, ruleset) {
	const feats = new Map(idx.feats).set("gift|hb", {name: "Gift", source: "HB", category: "O", entries: [text]});
	const char = {...newCharacter({ruleset, name: "Test"}), levels: [{class: "fighter|tst", hp: null}], pools: {"extra:feats": ["gift|hb"]}};
	const {sheet, warnings} = evaluate(char, {...idx, feats});
	const limits = warnings.filter(({key, params}) => key === "warn.data" && params.code === "limit");
	return {attacks: sheet.attacks.map(attack => attack.name), limits: limits.map(({params}) => [params.name, params.field])};
}

test("the sheet names an attack that counts only for some targets, with both rules", () => {
	const claws = "Your claws are natural weapons. If you hit with them, you deal {@damage 1d6} slashing damage";
	const newClaws = "You have claws that you can use to make Unarmed Strikes. When you hit with them, the strike deals {@damage 1d6} plus your Strength modifier Slashing damage";
	const blade = "The blade counts as a simple melee weapon for you. It deals {@damage 1d8} fire damage";
	for (const ruleset of ["2014", "2024"]) {
		for (const text of [claws, newClaws, blade]) {
			assert.deepEqual(sheetWith(`${text}.`, ruleset), {attacks: ["Gift", "Unarmed Strike"], limits: []});
			assert.deepEqual(sheetWith(`${text} if the target is a fiend.`, ruleset), {attacks: ["Unarmed Strike"], limits: [["Gift", "attacks"]]});
		}
		assert.deepEqual(sheetWith("Your familiar's claws are natural weapons that deal {@damage 1d10} slashing damage.", ruleset).limits, []);
	}
	assert.ok(en["finding.limit"] && en["finding.name.attacks"]);
});

test("words behind the damage that are no condition change nothing", () => {
	const read = text => naturalWeapons([{name: "Gift", entries: [`Your claws are natural weapons. ${text}`]}]).map(weapon => weapon.die);
	for (const text of [
		"When you hit with them, you deal {@damage 1d6} slashing damage to the target.",
		"When you hit with them, you deal {@damage 1d6} slashing damage to a creature, and if it is a fiend, it falls.",
		"They deal {@damage 1d6} slashing damage if you hit.",
		"They deal {@damage 1d6} piercing or slashing damage, as appropriate to the natural weapon you chose.",
		"When you hit with them, you deal {@damage 1d6} slashing damage, then you regain hit points equal to the damage you dealt.",
		"If you hit, you deal piercing damage equal to {@damage 1d6} + your Strength modifier if using your left claw or slashing damage if using your right one.",
		"They deal {@damage 1d6} slashing damage on a hit if it's empty.",
		"They deal {@damage 1d6} slashing damage on a hit; only a fiend feels no pain.",
		// A larger die, more to add, and targets that every hit has
		"They deal {@damage 1d6} slashing damage, increasing to {@damage 1d8} at 5th level.",
		"They deal {@damage 1d6} slashing damage, provided you make the attack with one of your hands.",
		"They deal {@damage 1d6} slashing damage in addition to your Strength modifier.",
		"They deal {@damage 1d6} slashing damage to any creature they hit.",
		"When you hit with them, you deal {@damage 1d6} slashing damage to one creature within reach.",
		"When you hit with them, you deal {@damage 1d6} slashing damage to a target within 5 feet of you.",
		"When you hit with them, you deal {@damage 1d6} slashing damage to a creature of your choice that you can see.",
	]) assert.deepEqual(read(text), ["1d6"], text);
});

test("a spirit or an ally in the text does not take the attack of the character away, with the words of both books", () => {
	const attack = "As a bonus action, you can make a melee spell attack against a creature within 5 feet of you. On a hit, the target takes {@damage 1d8} + your Wisdom modifier radiant damage.";
	const newAttack = "As a Bonus Action, you can make a melee spell attack against a creature within 5 feet of you. On a hit, the attack deals Radiant damage equal to {@damage 1d8} plus your Wisdom modifier.";
	for (const text of [attack, newAttack]) {
		for (const more of ["The spirit is within 30 feet of you.", "The ally can use the bonus once.", "The spirit is filled with fury."]) {
			assert.equal(featureWeapons([{name: "Gift", entries: [`${text} ${more}`]}], () => null).length, 1, more);
		}
	}
});

test("a larger die in the sentence of the damage counts from its level on", () => {
	const text = "If you hit with them, you deal {@damage 1d4} slashing damage, increasing to {@damage 1d6} at 5th level and {@damage 1d8} at 11th level.";
	const dieAt = level => naturalWeapons([{name: "Gift", entries: [`Your claws are natural weapons. ${text}`]}], level).map(weapon => weapon.die);
	assert.deepEqual([1, 4, 5, 11].map(dieAt), [["1d4"], ["1d4"], ["1d6"], ["1d8"]]);
});

test("a sentence before the weapon that is about something else does not take the weapon away, with the words of both books", () => {
	const before = [
		"Your companion gains a +2 bonus to its armor class.", "Previously, you could not speak.", "You no longer have to eat.",
		"Your familiar's bite is a natural weapon that deals {@damage 1d4} piercing damage.", "Your ally can stand up.",
	];
	const own = [
		"Your claws are natural weapons. If you hit with them, you deal {@damage 1d6} slashing damage.",
		"You have claws that you can use to make Unarmed Strikes. When you hit with them, the strike deals {@damage 1d6} plus your Strength modifier Slashing damage.",
	];
	for (const text of own) {
		const dice = sentence => naturalWeapons([{name: "Gift", entries: [sentence, text]}]).map(weapon => weapon.die);
		for (const sentence of before) assert.deepEqual(dice(sentence), ["1d6"], sentence);
	}
});

test("the sheet names a better unarmed strike that it leaves out, with both rules", () => {
	const texts = ["Your unarmed strikes deal {@damage 1d6} bludgeoning damage", "You can roll {@damage 1d6} in place of the normal damage of your Unarmed Strike"];
	for (const ruleset of ["2014", "2024"]) {
		for (const text of texts) {
			assert.deepEqual(sheetWith(`${text}.`, ruleset).limits, [], text);
			assert.deepEqual(sheetWith(`${text} against undead.`, ruleset).limits, [["Gift", "attacks"]], text);
		}
		assert.deepEqual(sheetWith("Your unarmed strikes deal {@damage 1d8} slashing damage and {@damage 1d8} fire damage.", ruleset).limits, [["Gift", "attacks"]]);
	}
});
