// Features that the app knows by their name: one that a class takes from another class, and the traits of a species whose
// versions leave out how often they can be used. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {RULESETS} from "../helpers/places.mjs";
import {runKeeper} from "../helpers/keeper.mjs";

const PLATE = {name: "Mock Plate", type: "HA", armor: true, ac: 18};
/** The sheet of a class that has a feature of the class `className`. */
function sheetWithFeatureOf (className, {ruleset, items = []}) {
	const source = ruleset === "2014" ? "PHB" : "XPHB";
	return runKeeper({ruleset, items, change: data => {
		data.classFeature.push({name: "Fast Movement", source, className, classSource: source, level: 1, entries: ["You run well without a heavy load."]});
		data.class.find(({name}) => name === "Keeper").classFeatures.push(`Fast Movement|${className}|${source}|1`);
	}}).sheet;
}

test("a feature that a class takes from another class gives its value", () => {
	for (const ruleset of RULESETS) {
		assert.equal(sheetWithFeatureOf("Barbarian", {ruleset}).speed.walk, 40, ruleset);
		assert.equal(sheetWithFeatureOf("Barbarian", {ruleset, items: [PLATE]}).speed.walk, sheetWithFeatureOf("Gardener", {ruleset, items: [PLATE]}).speed.walk, `${ruleset}, heavy armor`);
		assert.equal(sheetWithFeatureOf("Gardener", {ruleset}).speed.walk, 30, `${ruleset}, the same name in another class`);
	}
});

test("Shifting has its uses also when the text of the version names only the rest", () => {
	const usesOf = (name, entries, ruleset) => {
		const {resources} = runKeeper({ruleset, species: {entries: [{type: "entries", name, entries}]}}).sheet;
		return resources.filter(counter => counter.name.startsWith("Shifting")).map(({max, recharge}) => [max, recharge]);
	};
	for (const ruleset of RULESETS) {
		for (const part of ["Beasthide", "Longtooth", "Swiftstride", "Wildhunt"]) {
			assert.deepEqual(usesOf(`Shifting (${part})`, ["You change your looks, and you regain all expended uses when you finish a long rest."], ruleset), [[3, "long"]], `${part}, ${ruleset}`);
		}
		assert.deepEqual(usesOf("Shifting", ["You change your looks."], ruleset), [], ruleset);
		const own = ["You change your looks.", "Once you use this trait, you can't use it again until you finish a short or long rest."];
		assert.deepEqual(usesOf("Shifting (Beasthide)", own, ruleset), [[1, "short"]], `the text counts first, ${ruleset}`);
	}
});
