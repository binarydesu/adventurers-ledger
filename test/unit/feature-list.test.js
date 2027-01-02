// The collectors of the features and of the Modes, and what the engine reads from them, through their own interface.
import {test} from "node:test";
import assert from "node:assert/strict";
import {actionSources} from "../../shared/engine/collect/action-sources.js";
import {featuresAtTable, featureEffects, idleParts, namedFeatures} from "../../shared/engine/collect/named-features.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {collectorsFor} from "../helpers/collectors.mjs";

const MAKER = "artificer|hb";
const block = (name, ...entries) => ({type: "entries", name, entries});
const armor = {
	name: "Armor Model", source: "HB", className: "Artificer", classSource: "HB", level: 3,
	entries: ["Choose one:", block("Heavy", "You are strong."), block("Light", {type: "refClassFeature", classFeature: "Hidden|Artificer|HB|3"})],
};
const hidden = {name: "Hidden", source: "HB", className: "Artificer", classSource: "HB", level: 3, entries: ["You hide."]};

function collectors (pick) {
	const maker = {name: "Artificer", source: "HB"};
	const idx = createIndex({class: [maker], classFeature: [armor, hidden]});
	const own = collectorsFor({state: pick ? {modes: {[`armor-model:${MAKER}`]: pick}} : {}}, idx);
	for (let level = 0; level < 3; level++) own.classes.advance(maker);
	own.feature = own.features.add(armor, {type: "class", classKey: MAKER}, {classKey: MAKER});
	own.modes.of(armor, MAKER); // The engine reads each feature of a class, and the first read opens the Mode.
	return own;
}

test("a feature has its place in the data, and its notes come with it", () => {
	const {features, notes, feature} = collectors();
	assert.deepEqual([feature.ref.prop, features.has({name: "armor model", source: "hb"}), features.add(null)], ["classFeature", true, null]);
	const nested = features.add({...hidden, _check: [{code: "form", field: "resist"}]}, {type: "class"}, {nested: true});
	assert.deepEqual([features.has(hidden), notes.list.length, nested.nested], [false, 1, true]);
	features.remove(nested);
	assert.deepEqual(features.all, [feature]);
});

test("a feature that a text names is bound by the option that names it", () => {
	const bound = pick => collectors(pick).modes.boundIn(armor, "Hidden|Artificer|HB|3", MAKER);
	assert.deepEqual([bound(), bound("heavy"), bound("light")], [{state: "choice", play: "idle"}, {state: "choice", play: "idle"}, {state: null, play: "used"}]);
	assert.deepEqual(collectors("other").modes.hasPick(), false);
	assert.deepEqual([collectors("heavy").modes.of(hidden, MAKER), collectors("heavy").modes.of(armor, null)], [null, null]);
});

test("the named features have the picked option of a Mode, and the idle parts have the others", () => {
	const names = pick => {
		const {features, modes, classes} = collectors(pick);
		const named = namedFeatures(features.all, modes, classes);
		return [named.map(n => [n.name, n.origin, n.cls]), idleParts(features.all, modes, classes).map(n => n.name)];
	};
	assert.deepEqual(names(), [[["Armor Model", "class", "artificer"]], ["Armor Model: Heavy", "Armor Model: Light"]]);
	assert.deepEqual(names("heavy"), [[["Armor Model", "class", "artificer"], ["Armor Model: Heavy", "class", "artificer"]], ["Armor Model: Light"]]);
});

test("the action list reads only the picked option", () => {
	const {features, expand} = actionSources(collectors("heavy"));
	assert.deepEqual(features[0].entries, ["Choose one:", armor.entries[1]]);
	assert.equal(actionSources(collectors()).features[0].entries, armor.entries);
	const ref = {type: "refClassFeature", classFeature: "Hidden|Artificer|HB|3"};
	assert.deepEqual([expand(ref, {source: "HB", classKey: MAKER})?.name, expand({...ref, classFeature: "Lost|Artificer|HB|3"}, {source: "HB"})], ["Hidden", null]);
});

test("a speed in the text of a feature counts unless curated.js has a rule with a speed for it", () => {
	const {classes} = collectors();
	const speed = {speed: () => 10};
	const texts = [{name: "Fast Movement", rules: [speed], classKey: MAKER}, {name: "Quick", rules: [speed], classKey: MAKER}, {name: "Trait", rules: [speed]}];
	const named = [{name: "Fast Movement", origin: "class", cls: "barbarian"}, {name: "Tough", origin: "optionalfeature", cls: null}];
	assert.deepEqual(featureEffects(named, texts, {classes, ruleset: "2014", onlyInState: new Map()}).map(e => [e.named.name, e.named.origin]), [
		["Tough", "optionalfeature"], ["Fast Movement", "class"], ["Quick", "class"], ["Trait", "optionalfeature"],
	]);
});

test("a feature of an option that is not in use does not count, and one of the picked option does", () => {
	const features = ["Oak Bow", "Oak Fist"].map(name => ({name, state: "choice", classKey: "keeper|hb", entries: ["Test."]}));
	const classes = {ruleName: () => "keeper"};
	const idle = [{name: "Oak Armor: Fist", entries: [{type: "list", items: [{type: "refSubclassFeature", subclassFeature: "Oak Fist|Keeper|HB|Oak|HB|3"}]}]}];
	assert.deepEqual(featuresAtTable(features, classes, idle).map(({name}) => name), ["Oak Bow"]);
	assert.deepEqual(featuresAtTable(features, classes).map(({name}) => name), ["Oak Bow", "Oak Fist"]);
});
