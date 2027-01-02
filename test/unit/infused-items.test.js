// What an infusion gives while its item is on the character. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {infusedEntries, isInfusion} from "../../shared/engine/infused-items.js";
import {runKeeper} from "../helpers/keeper.mjs";

const HIDE = ["A creature gains a +1 bonus to Armor Class while wearing (armor) or wielding (shield) the infused item.",
	"The bonus increases to +2 when you reach 5th level in this class."];

test("the text stands in the words of a state, with the bonus of the level", () => {
	assert.deepEqual(infusedEntries(HIDE, 4), ["You gain a +1 bonus to Armor Class."]);
	assert.deepEqual(infusedEntries(HIDE, 5), ["You gain a +2 bonus to Armor Class."]);
	assert.deepEqual(infusedEntries(["While wearing this oak helmet, a creature has advantage on initiative rolls."], 1), ["You have advantage on initiative rolls."]);
	assert.equal(isInfusion({featureType: ["AI"]}), true);
	for (const entry of [null, {}, {featureType: "AI"}, {featureType: ["EI"]}]) assert.equal(isInfusion(entry), false);
});

test("an infusion is a switch on the sheet, and the same text of another option is none", () => {
	for (const ruleset of ["2014", "2024"]) {
		const sheet = (code, modes = {}) => {
			const option = {name: "Oak Hide", source: "HB", featureType: [code], entries: HIDE};
			const cls = {optionalfeatureProgression: [{name: "Infusions", featureType: [code], progression: {1: 1}}]};
			const given = {ruleset, level: 6, cls, change: data => data.optionalfeature.push(option)};
			const {pools} = runKeeper(given);
			const {id} = pools.find(({types}) => types?.includes(code));
			return runKeeper({...given, char: {pools: {[id]: ["oak hide|hb"]}, state: {modes}}}).sheet;
		};
		const [off, on] = [{}, {"state-oak-hide": "on"}].map(modes => sheet("AI", modes));
		assert.deepEqual(off.states.map(({name, ends}) => [name, ends]), [["Oak Hide", null]], ruleset);
		assert.equal(on.ac.value - off.ac.value, 2, ruleset);
		assert.equal(sheet("OTHER").states, undefined);
	}
});

test("the player picks the resistance of an infused armor", () => {
	const text = "While wearing this armor, a creature has resistance to one of the following damage types, which you choose when you infuse the item: acid, cold, or fire.";
	assert.deepEqual(infusedEntries([text], 1), ["You have resistance to one of the following damage types of your choice: acid, cold, or fire."]);
});
