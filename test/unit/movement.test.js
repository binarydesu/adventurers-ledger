// Jumps, falls, the load, cover and the checks with tools, for both rules versions, with the reason of each value. All texts are made up.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";
import {validateState} from "../../shared/character.js";
import {applyFields, diffFields} from "../../shared/character-fields.js";
import {restState} from "../../shared/engine/rest.js";
import {fall, fallDamage} from "../../shared/engine/sheet/movement.js";
import {effectOf} from "../../shared/engine/text-effects.js";

const RULESETS = ["2014", "2024"];
const abilities = {method: "manual", base: {str: 15, dex: 14, con: 10, int: 12, wis: 10, cha: 8}};
const named = (name, ...entries) => ({name, entries});
const sheetOf = (features = [], {ruleset = "2024", char = {}, ...more} = {}) => runKeeper({features, ruleset, char: {abilities, ...char}, ...more}).sheet;
const reasons = parts => parts.map(({name, label, value}) => [name || label, value]);

test("a jump comes from Strength, and the half of it without a running start", () => {
	for (const ruleset of RULESETS) {
		const {long, high, runUp} = sheetOf([], {ruleset}).jumps;
		assert.deepEqual([long.run, long.stand, high.run, high.stand, runUp], [15, 7, 5, 2, 10], ruleset);
		assert.deepEqual([reasons(long.parts), reasons(high.parts)], [[["ability.str", 15]], [["base", 3], ["ability.str", 2]]]);
	}
});

test("features change the jumps, and each one is a reason", () => {
	const cases = [
		[["Your jump distance is tripled."], [45, 21, 15, 6]],
		[["When you make a running long jump, the distance you can cover increases by a number of feet equal to your Dexterity modifier."], [17, 7, 5, 2]],
		[["You can add 10 feet to your long jump distance and 3 feet to your high jump distance."], [25, 17, 8, 5]],
		[["Your long jump is up to 20 feet and your high jump is up to 10 feet, with or without a running start."], [20, 20, 10, 10]],
		[["You don't need a running start to make a long jump or a high jump."], [15, 15, 5, 5]],
	];
	for (const ruleset of RULESETS) for (const [entries, expected] of cases) {
		const {long, high} = sheetOf([named("Springs", ...entries)], {ruleset}).jumps;
		assert.deepEqual([long.run, long.stand, high.run, high.stand], expected, `${ruleset} ${entries}`);
		assert.equal(long.parts.reduce((all, {value}) => all + value, 0), long.run);
		if (long.run !== 15) assert.equal(long.parts.at(-1).name, "Springs");
	}
	const light = sheetOf([named("Light Step", "You can determine your jump distance using your Dexterity rather than your Strength.")],
		{char: {abilities: {...abilities, base: {...abilities.base, dex: 18}}}}).jumps;
	assert.deepEqual([light.long.run, light.high.run, light.by], [18, 7, "Light Step"]);
	assert.equal(sheetOf([named("Short Start", "You can make a running long jump or a running high jump after moving only 5 feet on foot.")]).jumps.runUp, 5);
});

test("a fall: 1d6 for each 10 feet, at most 20 dice, and less with a feature", () => {
	assert.deepEqual([9, 10, 35, 500].map(feet => fall(feet, []).dice), ["", "1d6", "3d6", "20d6"]);
	for (const ruleset of RULESETS) {
		const slow = "You can use your reaction when you fall to reduce any falling damage you take by an amount equal to five times your keeper level.";
		const {falls} = sheetOf([named("Soft Landing", slow), named("Glide", "When you fall, you can subtract up to 100 feet from the fall when calculating falling damage.")], {ruleset});
		assert.deepEqual(falls, [{name: "Soft Landing", less: 30, reaction: true}, {name: "Glide", lessFeet: 100}]);
		assert.deepEqual(fall(150, falls), {feet: 50, dice: "5d6", less: 30, half: false, by: ["Glide", "Soft Landing"]});
	}
	const [none] = sheetOf([named("Feather", "You take no damage from falling 60 feet or less.")]).falls;
	assert.deepEqual([fall(60, [none]).dice, fall(70, [none]).dice, fall(60, [none]).by], ["", "7d6", ["Feather"]]);
	assert.deepEqual([fallDamage(20, {less: 5, half: true}), fallDamage(4, {less: 30})], [7, 0]);
	assert.equal(effectOf("When you fall into water, you take no damage from the fall"), null);
	assert.equal(effectOf("The target takes no damage from falling"), null);
});

test("the load: capacity with its reasons, coins with their weight, and a mark above the limit", () => {
	for (const ruleset of RULESETS) {
		const {carry} = sheetOf([named("Broad Back", "You count as one size larger when determining your carrying capacity.")],
			{ruleset, items: [{name: "Anvil", weight: 400}], char: {currency: {cp: 0, sp: 0, ep: 0, gp: 2600, pp: 0}}});
		assert.deepEqual([carry.capacity, carry.lifts, carry.weight, carry.coins, carry.isOver], [450, 900, 452, 52, true]);
		assert.deepEqual([carry.strength, carry.reasons], [15, [{name: "Broad Back", times: 2}]]);
	}
	assert.equal(sheetOf([named("Mule", "Your carrying capacity is tripled, and you never tire.")]).carry.capacity, 675);
	assert.deepEqual(sheetOf([], {species: {size: ["L"]}}).carry.reasons, [{size: "L", times: 2}]);
});

test("the variant for a load takes speed in 2014, with its reason, and 2024 does not have it", () => {
	const run = (ruleset, weight) => runKeeper({
		ruleset, items: [{name: "Anvil", weight}], char: {abilities}, opts: {sourcePolicy: {mode: "all", list: [], variants: {encumbrance: "on"}}},
	}).sheet;
	const seen = sheet => [sheet.speed.walk, sheet.speedParts.at(-1).name, sheet.rollMods.length];
	assert.deepEqual(seen(run("2014", 75)), [30, undefined, 0]);
	assert.deepEqual(seen(run("2014", 80)), [20, "Encumbered", 0]);
	const heavy = run("2014", 160);
	assert.deepEqual(seen(heavy), [10, "Heavily encumbered", 1]);
	assert.deepEqual([heavy.rollMods[0].mode, heavy.rollMods[0].targets.includes("save.con"), heavy.rollMods[0].targets.includes("save.wis")], ["disadvantage", true, false]);
	assert.deepEqual(seen(run("2024", 160)), [30, undefined, 0]);
	assert.equal(sheetOf([], {ruleset: "2014", items: [{name: "Anvil", weight: 160}]}).speed.walk, 30, "without the variant");
});

test("cover counts for the armor class and Dexterity saves, the better one counts, and a rest ends it", () => {
	for (const ruleset of RULESETS) {
		const open = sheetOf([], {ruleset});
		const state = validateState({cover: "half"});
		assert.equal(state.cover, "half");
		const half = sheetOf([], {ruleset, char: {state}});
		assert.deepEqual([half.ac.value - open.ac.value, half.saves.dex.total - open.saves.dex.total, half.saves.str.total - open.saves.str.total], [2, 2, 0]);
		assert.deepEqual([reasons(half.ac.parts).at(-1), half.cover], [["cover.half", 2], {kind: "half", value: 2, by: null}]);
		const wall = [named("Wall of Leaves", "You have three-quarters cover.")];
		const both = sheetOf(wall, {ruleset, char: {state}});
		assert.deepEqual([both.ac.value - open.ac.value, both.cover.by], [5, "Wall of Leaves"]);
		assert.equal(restState({ruleset, state}, open, "short").cover, undefined);
	}
	assert.equal(validateState({cover: "total"}).cover, undefined);
});

test("a check with a tool: the proficiency, Expertise and half of the bonus, each with its reason", () => {
	const tool = (sheet, name) => sheet.tools.find(one => one.name === name);
	for (const ruleset of RULESETS) {
		const learned = named("Craft", "You gain proficiency with smith's tools.");
		const plain = tool(sheetOf([learned], {ruleset}), "smith's tools");
		assert.deepEqual([plain.level, plain.checks.int.total, reasons(plain.checks.int.parts)], [1, 4, [["ability.int", 1], ["proficiency", 3]]]);
		assert.equal(plain.checks.str.total, 5);
		const master = named("Master", "Your proficiency bonus is doubled for any ability check you make that uses your proficiency with a tool.");
		assert.deepEqual(reasons(tool(sheetOf([learned, master], {ruleset}), "smith's tools").checks.int.parts), [["ability.int", 1], ["proficiency", 3], ["Master", 3]]);
		const expert = named("Craft", "You gain proficiency with smith's tools. Your proficiency bonus is doubled for any ability check you make with those tools.");
		assert.deepEqual([tool(sheetOf([expert], {ruleset}), "smith's tools").level, tool(sheetOf([expert], {ruleset}), "smith's tools").checks.int.total], [2, 7]);
		const carried = sheetOf([], {ruleset, items: [{name: "Odd Tools", type: "AT", rarity: "none", entries: [{type: "item", name: "Ability:", entries: ["Wisdom"]}]}]});
		assert.deepEqual([tool(carried, "odd tools").level, tool(carried, "odd tools").ability, tool(carried, "odd tools").checks.wis.total], [0, "wis", 0]);
	}
});

test("Expertise with thieves' tools is only an option when the text of the feature names them", () => {
	const learned = named("Craft", "You gain proficiency with thieves' tools.");
	const both = "Choose two of your skill proficiencies, or one of your skill proficiencies and your proficiency with thieves' tools.";
	const options = text => runKeeper({features: [learned, named("Expertise", text)]}).pools.find(p => p.id === "expertise").options.map(o => o.value);
	assert.ok(options(both).includes("thieves' tools"));
	assert.ok(!options("Choose two of your skill proficiencies.").includes("thieves' tools"));
	const {sheet} = runKeeper({features: [learned, named("Expertise", both)], char: {pools: {expertise: ["thieves' tools"]}}});
	assert.deepEqual([sheet.tools[0].level, sheet.tools[0].ability], [2, "dex"]);
});

test("a save carries the cover, and the end of the cover", () => {
	const [open, half] = [{state: validateState({})}, {state: validateState({cover: "half"})}];
	const stored = applyFields(open, diffFields(open, half));
	assert.equal(stored.state.cover, "half");
	assert.equal("cover" in applyFields(stored, diffFields(half, open)).state, false);
});

test("a class with a name of two words makes a fall softer by its level", () => {
	const effect = effectOf("You can use your reaction when you fall to reduce any falling damage you take by an amount equal to five times your stone dancer level");
	assert.deepEqual(effect.fall, {less: {times: 5, level: "stone dancer"}, reaction: true});
});
