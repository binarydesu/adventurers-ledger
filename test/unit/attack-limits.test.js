// An attack whose damage counts only under a condition has no row, and the player reads that under "Not applied by the
// app". All names and texts are invented.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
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
	]) assert.deepEqual(read(text), ["1d6"], text);
});
