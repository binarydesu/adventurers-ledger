// More of the Foundry VTT export and import: the speeds, the initiative, the points of classes and the charges of items.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex, seededRand} from "../helpers.mjs";
import {newCharacter, validateCharacter} from "../../shared/character.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {classFeatureId, parseClassFeatureRef} from "../../shared/engine/data-index.js";
import {randomCharacter} from "../../shared/engine/random-character.js";
import {exportFoundryActor, FOUNDRY_FLAG} from "../../shared/foundry.js";
import {importFoundryActor} from "../../shared/foundry-import.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const make = (opts, extra = {}) => {
	const c = randomCharacter(idx, {level: 5, rand: seededRand(3), ...opts});
	return validateCharacter({...c, ...extra, state: {...c.state, ...extra.state}});
};
const fighter = extra => make({ruleset: "2024", classKey: "fighter|tst"}, extra);
const barbarian = extra => make({ruleset: "2014", classKey: "barbarian|ts1"}, extra);

/** The file of a character. `edit` can change what the sheet has. */
function exportJson (char, edit = () => {}) {
	const res = evaluate(char, idx);
	edit(res);
	return JSON.parse(JSON.stringify(exportFoundryActor(char, res, idx)));
}
const itemOf = (actor, name) => actor.items.find(i => i.name === name);
const modifier = (target, value) => ({id: `m-${target}`, target, value, note: null});

// -------------------------------------------------------------------------------------------------
// Speeds

test("export: a walking speed of 0 is 0 at the actor and at the species, and other speeds of 0 stay out", () => {
	const speeds = speed => {
		const actor = exportJson(fighter(), res => { res.sheet.speed = speed; });
		return [actor.system.attributes.movement, actor.items.find(i => i.type === "race").system.movement];
	};
	assert.deepEqual(speeds({walk: 0, fly: 40, swim: 0}), [{units: "ft", walk: 0, fly: 40}, {walk: 0, units: "ft"}]);
	assert.deepEqual(speeds({walk: 25}), [{units: "ft", walk: 25}, {walk: 25, units: "ft"}]);
	// Without a number on the sheet, the species has the usual speed.
	for (const speed of [{fly: 40}, {walk: null, fly: 40}, {walk: "x", fly: 40}]) assert.deepEqual(speeds(speed), [{units: "ft", fly: 40}, {walk: 30, units: "ft"}]);
});

test("export: a custom modifier that takes the whole speed away gives 0", () => {
	const actor = exportJson(fighter({customModifiers: [modifier("speed", -99)]}));
	assert.equal(actor.system.attributes.movement.walk, 0);
	assert.equal(actor.items.find(i => i.type === "race").system.movement.walk, 0);
});

// -------------------------------------------------------------------------------------------------
// Initiative

/** The initiative that dnd5e 6.1.1 computes from the file: Dexterity, the bonus, and what exhaustion takes (2024 rules). */
function foundryInitiative (actor) {
	const {abilities, attributes} = actor.system;
	return Math.floor((abilities.dex.value - 10) / 2) + Number(attributes.init?.bonus ?? 0) - (actor.flags[FOUNDRY_FLAG].ruleset === "2024" ? 2 * attributes.exhaustion : 0);
}
/** A character without a class, so that nothing else changes the initiative. */
const bare = (value, {ruleset = "2024", dex = 14, exhaustion = 0} = {}) => {
	const c = newCharacter({ruleset, name: "Ini"});
	return validateCharacter({...c, abilities: {method: "manual", base: {str: 10, dex, con: 10, int: 10, wis: 10, cha: 10}}, customModifiers: value ? [modifier("initiative", value)] : [], state: {...c.state, exhaustion}});
};

test("export: the initiative of the sheet and of Foundry are the same", () => {
	const actor = exportJson(bare(5));
	assert.equal(evaluate(bare(5), idx).sheet.initiative, 7);
	assert.deepEqual(actor.system.attributes.init, {bonus: "5"});
	assert.equal(foundryInitiative(actor), 7);
	assert.deepEqual(exportJson(bare(-3)).system.attributes.init, {bonus: "-3"});
	// Foundry adds Dexterity by itself, so a character without a bonus has no field.
	for (const dex of [8, 10, 15]) assert.equal(Object.hasOwn(exportJson(bare(0, {dex})).system.attributes, "init"), false);
});

test("export: Foundry takes the exhaustion of the 2024 rules off by itself", () => {
	for (const ruleset of ["2024", "2014"]) {
		for (const value of [5, 0]) {
			const c = bare(value, {ruleset, exhaustion: 2});
			const actor = exportJson(c);
			assert.equal(actor.system.attributes.init?.bonus, value ? "5" : undefined);
			assert.equal(foundryInitiative(actor), evaluate(c, idx).sheet.initiative);
		}
	}
});

test("export: a feat with a bonus to the initiative is in the number, because its item has no active effect", () => {
	const c = fighter();
	const {sheet, features} = evaluate(c, idx);
	assert.ok(features.some(f => f.name === "Alert"));
	assert.equal(sheet.initiative, sheet.mod.dex + sheet.pb);
	const actor = exportJson(c);
	assert.deepEqual(actor.system.attributes.init, {bonus: String(sheet.pb)});
	assert.deepEqual(itemOf(actor, "Alert").effects, []);
	assert.equal(actor.flags.dnd5e, undefined);
	assert.equal(importFoundryActor(actor, idx).result.sheet.initiative, sheet.initiative);
});

test("round trip: the bonus to the initiative counts once, and a number in the file adds nothing", () => {
	const actor = exportJson(bare(5));
	const back = importFoundryActor(actor, idx);
	assert.equal(back.result.sheet.initiative, 7);
	assert.deepEqual(exportJson(back.char).system.attributes.init, {bonus: "5"});
	delete actor.flags[FOUNDRY_FLAG];
	for (const init of [{bonus: "5"}, {bonus: 5, value: 9}, {roll: {bonus: "1d4"}}, null, "x"]) {
		actor.system.attributes.init = init;
		assert.equal(importFoundryActor(actor, idx).result.sheet.initiative, 2);
	}
});

// -------------------------------------------------------------------------------------------------
// The points of classes

/** An index with one more class. It has a column for its points, and the features {name: level}. */
function withClass (name, ruleset, column, features) {
	const copy = {...idx, classes: new Map(idx.classes), classFeatures: new Map(idx.classFeatures)};
	const base = {...idx.classes.get("fighter|tst"), name, edition: ruleset === "2024" ? "one" : "classic", featProgression: [], itemMasteriesProgression: undefined};
	const uids = Object.entries(features).map(([feature, level]) => [`${feature}|${name}|TST|${level}`, {name: feature, source: "TST", className: name, classSource: "TST", level, entries: ["Test feature."]}]);
	for (const [uid, feature] of uids) copy.classFeatures.set(classFeatureId(parseClassFeatureRef(uid)), feature);
	copy.classes.set(`${name.toLowerCase()}|tst`, {...base, classTableGroups: [{colLabels: [column], rows: Array.from({length: 20}, (_, i) => [i ? i + 1 : 0])}], classFeatures: uids.map(([uid]) => uid)});
	return copy;
}
/** A level 5 character of these classes, with all points of `spent` spent. */
const pointed = (ruleset, classes, spent = {}, extra = {}) => {
	const c = newCharacter({ruleset, name: "Pat"});
	return validateCharacter({...c, levels: classes.flatMap(([name, n]) => Array.from({length: n}, () => ({class: `${name}|tst`, hp: null}))), ...extra, state: {...c.state, resourcesUsed: spent}});
};
const exported = (char, index) => JSON.parse(JSON.stringify(exportFoundryActor(char, evaluate(char, index), index)));
const usesOf = actor => Object.fromEntries(actor.items.filter(i => i.system.uses).map(i => [i.name, i.system.uses]));

const POINTS = [
	["Monk", "2014", "Ki Points", "Ki", "sr"], ["Monk", "2024", "Focus Points", "Monk's Focus", "sr"],
	["Sorcerer", "2014", "Sorcery Points", "Font of Magic", "lr"], ["Sorcerer", "2024", "Sorcery Points", "Font of Magic", "lr"],
];

test("round trip: the points of a monk and of a sorcerer are at the feature that has them in Foundry", () => {
	for (const [name, ruleset, column, feature, period] of POINTS) {
		const index = withClass(name, ruleset, column, {"Another Feature": 1, [feature]: 2});
		const id = `res:${name.toLowerCase()}|tst:${column.toLowerCase().replace(" ", "-")}`;
		const c = pointed(ruleset, [[name.toLowerCase(), 5]], {[id]: 2});
		const actor = exported(c, index);
		assert.deepEqual(usesOf(actor), {[feature]: {max: "5", spent: 2, recovery: [{period, type: "recoverAll"}]}}, `${name} ${ruleset}`);
		assert.deepEqual(importFoundryActor(actor, index).char.state.resourcesUsed, {[id]: 2});
		// The same for a file from another program.
		delete actor.flags[FOUNDRY_FLAG];
		assert.deepEqual(importFoundryActor(actor, index).char.state.resourcesUsed, {[id]: 2});
	}
});

test("export: without the feature, or for another class, the points have no item", () => {
	const none = withClass("Monk", "2024", "Focus Points", {"Another Feature": 2, Ki: 2});
	assert.deepEqual(usesOf(exported(pointed("2024", [["monk", 5]]), none)), {});
	// The first level has no points yet.
	const early = withClass("Monk", "2024", "Focus Points", {"Monk's Focus": 1});
	assert.deepEqual(usesOf(exported(pointed("2024", [["monk", 1]]), early)), {});
	// Another class with points of this name does not take the feature of the sorcerer.
	const caller = withClass("Caller", "2024", "Sorcery Points", {"Another Feature": 1});
	const both = withClass("Sorcerer", "2024", "Sorcery Points", {"Font of Magic": 2});
	const index = {...both, classes: new Map([...both.classes, ...caller.classes]), classFeatures: new Map([...both.classFeatures, ...caller.classFeatures])};
	assert.equal(usesOf(exported(pointed("2024", [["caller", 5], ["sorcerer", 3]]), index))["Font of Magic"].max, "3");
	// An own counter of the player with this name is not the points of the class.
	const own = pointed("2024", [["fighter", 5]], {}, {customResources: [{id: "a", name: "Sorcery Points", max: 4, recharge: "long"}]});
	const named = {...idx, classFeatures: new Map(idx.classFeatures)};
	const [key] = [...named.classFeatures.keys()].filter(k => k.startsWith("extra attack|fighter"));
	named.classFeatures.set(key, {...named.classFeatures.get(key), name: "Font of Magic"});
	assert.equal(usesOf(exported(own, named))["Font of Magic"], undefined);
});
