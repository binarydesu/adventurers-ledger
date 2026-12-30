// The reach that a text gives an unarmed strike or a natural weapon. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {longerReach, reachIn} from "../../shared/engine/attack-reach.js";

test("the reach of a weapon, in the words of the books and of homebrew", () => {
	for (const [line, feet] of [
		["It has a reach of 10 feet.", 10],
		["Your stinger is a natural weapon with a reach of 10 ft.", 10],
		["It deals 1d6 cold damage, as well as 15 feet of reach.", 15],
		["You can make unarmed strikes with it against targets up to 10 feet away from you.", 10],
		["Your reach with unarmed strikes increases to 10 feet.", 10],
		["It deals 1d4 damage and has the reach property.", 10],
		["Each creature within 20 feet can hear it.", null],
	]) assert.equal(reachIn([line]), feet, line);
});

test("a longer reach counts only when it is there with each attack", () => {
	for (const [line, feet] of [
		["While you glow, your reach is 5 feet greater than normal.", null],
		["In this form, your reach is 5 feet greater than normal.", 10],
		["Your reach increases by 5ft.", 10],
		["Your reach with unarmed attacks increases to 10 feet.", 10],
		["Your reach with melee weapons, unarmed strikes, and your hands to hold things and ropes increases by 5 feet.", 10],
		["Your reach is increased by 5 feet when making unarmed strikes.", 10],
		["Your reach with whips, unarmed strikes and hooks increases by 5 feet.", 10],
		["The range of your unarmed strikes increases by 5 feet.", 10],
		["Until the end of your turn, your reach increases by 5 feet.", null],
		["When you use it, your reach increases by 5 feet for that attack.", null],
	]) assert.equal(longerReach([line]), feet, line);
});

test("the reach property stands anywhere in the list of the properties, also in a long one", () => {
	const isReach = text => reachIn([text]) === 10;
	for (const text of ["the reach property", "the finesse and reach properties", "the finesse, light, and reach properties", "the reach, light and two-handed properties", "the heavy reach property"]) assert.equal(isReach(`It has ${text}.`), true, text);
	for (const text of ["the finesse property", "the reach of the light", "reach properties"]) assert.equal(isReach(`It has ${text}.`), false, text);
	const start = performance.now();
	assert.equal(isReach(`It has the ${"light and ".repeat(35)}reach${" and light".repeat(35)}.`), false);
	assert.ok(performance.now() - start < 500);
});
