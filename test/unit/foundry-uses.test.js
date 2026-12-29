// The uses of features in the Foundry VTT export and import: `system.uses` of the items.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex, seededRand} from "../helpers/helpers.mjs";
import {validateCharacter} from "../../shared/character.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {randomCharacter} from "../../shared/engine/random-character.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {FOUNDRY_FLAG} from "../../shared/foundry/format.js";
import {importFoundryActor} from "../../shared/foundry/import.js";
import {createIndex} from "../../shared/engine/data-index.js";

let idx, bundle;
before(async () => {
	const fixture = await fixtureIndex();
	({idx} = fixture);
	bundle = fixture.res.json;
});

const SECOND_WIND = "res:fighter|tst:second-wind";
const ACTION_SURGE = "res:action-surge:fighter|tst";
const RAGES = "res:barbarian|ts1:rages";

const make = (opts, used = {}, extra = {}) => {
	const c = randomCharacter(idx, {level: 5, rand: seededRand(3), ...opts});
	return validateCharacter({...c, ...extra, state: {...c.state, resourcesUsed: used}});
};
const fighter = (used, extra) => make({ruleset: "2024", classKey: "fighter|tst"}, used, extra);
const barbarian = (used, extra) => make({ruleset: "2014", classKey: "barbarian|ts1"}, used, extra);
/** A priest with a free spell of its subclass. */
const priest = () => make({ruleset: "2024", classKey: "priest|tst"}, {}, {subclasses: {"priest|tst": "priest|tst|dawn|tst"}});
const own = (id, name, max = 3, recharge = "long") => ({id, name, max, recharge});

/** The file of a character. `edit` can change what the sheet has. */
function exportJson (char, edit = () => {}) {
	const res = evaluate(char, idx);
	edit(res);
	return JSON.parse(JSON.stringify(exportFoundryActor(char, res, idx)));
}
const itemOf = (actor, name, type = "feat") => actor.items.find(i => i.name === name && i.type === type);
const withUses = actor => actor.items.filter(i => i.system.uses).map(i => i.name).sort();

test("export: a feature has the maximum, the spent uses and the recovery of its counter", () => {
	const c = fighter({[SECOND_WIND]: 2, [ACTION_SURGE]: 1});
	const actor = exportJson(c);
	const max = evaluate(c, idx).sheet.resources.find(r => r.id === SECOND_WIND).max;
	// One use on a short rest, all on a long rest. Foundry takes the first entry that fits the rest.
	assert.deepEqual(itemOf(actor, "Second Wind").system.uses, {max: String(max), spent: 2, recovery: [{period: "lr", type: "recoverAll"}, {period: "sr", type: "formula", formula: "1"}]});
	// Foundry also takes "sr" at a long rest.
	assert.deepEqual(itemOf(actor, "Action Surge").system.uses, {max: "1", spent: 1, recovery: [{period: "sr", type: "recoverAll"}]});
	assert.deepEqual(withUses(actor), ["Action Surge", "Second Wind"]);
});

test("round trip: the import gives the same spent uses, and a second export the same file", () => {
	for (const c of [fighter({[SECOND_WIND]: 2, [ACTION_SURGE]: 1}), barbarian({[RAGES]: 2})]) {
		const actor = exportJson(c);
		assert.deepEqual(exportJson(c), actor);
		const {char} = importFoundryActor(actor, idx);
		assert.deepEqual(char.state.resourcesUsed, c.state.resourcesUsed);
		assert.deepEqual(exportJson(char).items.map(i => i.system.uses), actor.items.map(i => i.system.uses));
	}
});

test("export: a counter of the class table goes to the feature of this name, in the plural or the singular", () => {
	const actor = exportJson(barbarian({[RAGES]: 1}));
	assert.deepEqual(itemOf(actor, "Rage").system.uses, {max: "3", spent: 1, recovery: [{period: "lr", type: "recoverAll"}]});
	assert.deepEqual(withUses(actor), ["Rage"]);
});

test("export: spent uses above the maximum or below zero are cut to it", () => {
	const spent = used => itemOf(exportJson({...fighter(), state: {resourcesUsed: used}}), "Second Wind").system.uses.spent;
	assert.equal(spent({[SECOND_WIND]: 99}), 3);
	assert.equal(spent({[SECOND_WIND]: -2}), 0);
	assert.equal(spent({[SECOND_WIND]: "x"}), 0);
	assert.equal(itemOf(exportJson({...fighter(), state: undefined}), "Second Wind").system.uses.spent, 0);
});

test("export: a counter counts at one item only, and an item has one counter", () => {
	const twice = exportJson(fighter(), res => {
		res.features.push({...res.features.find(f => f.name === "Action Surge"), source: "HB"});
	});
	assert.deepEqual(withUses(twice), ["Action Surge", "Second Wind"]);
	const two = exportJson(fighter({[ACTION_SURGE]: 1}, {customResources: [own("a", "Action Surge", 7)]}));
	assert.equal(itemOf(two, "Action Surge").system.uses.max, "1");
	assert.equal(two.items.filter(i => i.system.uses?.max === "7").length, 0);
});

test("export: a counter does not go to a feature of the same name from another origin", () => {
	const actor = exportJson(barbarian(), res => {
		const rage = res.features.find(f => f.name === "Rage");
		res.features.unshift({...rage, classKey: null, origin: {type: "species", name: "Forkling"}});
	});
	assert.deepEqual(actor.items.filter(i => i.name === "Rage").map(i => [i.system.type.value, i.system.uses?.max]), [["race", undefined], ["class", "3"]]);
});

test("export: counters without a limit, without an item, and charges have no uses", () => {
	const none = exportJson(barbarian({[RAGES]: 1}, {customResources: [own("x", "Tokens of the DM")]}), res => {
		Object.assign(res.sheet.resources[0], {max: 0, unlimited: true});
		res.sheet.resources.push({id: "item:q", name: "Rage", max: 5, recharge: "day", origin: {type: "item", name: "Rage", entryId: "q"}});
	});
	assert.deepEqual(withUses(none), []);
	const manual = exportJson(barbarian({"custom:t": 2}, {customResources: [own("t", "Fast Movement", 4, "none")]}));
	assert.deepEqual(itemOf(manual, "Fast Movement").system.uses, {max: "4", spent: 2, recovery: []});
});

test("round trip: the free uses of a spell are at the spell, unless the character also casts it with slots", () => {
	const c = priest();
	const free = evaluate(c, idx).sheet.resources.find(r => r.origin.spell === "veil|tst");
	c.state.resourcesUsed = {[free.id]: 1};
	const actor = exportJson(c);
	assert.deepEqual(itemOf(actor, "Veil", "spell").system.uses, {max: "1", spent: 1, recovery: [{period: "lr", type: "recoverAll"}]});
	assert.deepEqual(importFoundryActor(actor, idx).char.state.resourcesUsed, {[free.id]: 1});
	// Foundry spends a use of the item at each cast, so a prepared spell gets none.
	const prepared = exportJson(c, res => res.sheet.spellcasting.classes[0].alwaysPrepared.push("veil|tst"));
	assert.equal(itemOf(prepared, "Veil", "spell").system.uses, undefined);
});

/** The file of a level 5 fighter whose subclass "Oak" names the features `parts`, and what the import makes of it. */
function oakFile (parts, {used = [], more = {}} = {}) {
	const ref = f => ({type: "refSubclassFeature", subclassFeature: `${f.name}|Fighter|TST|Oak|HB|3`});
	const sub = {source: "HB", className: "Fighter", classSource: "TST", subclassShortName: "Oak", subclassSource: "HB", level: 3};
	const all = JSON.parse(bundle);
	all.subclass.push({name: "Oak", shortName: "Oak", source: "HB", className: "Fighter", classSource: "TST", subclassFeatures: ["Oak|Fighter|TST|Oak|HB|3"]});
	all.subclassFeature.push({...sub, name: "Oak", entries: ["The start.", ...parts.map(ref)]}, ...parts.map(f => ({...sub, ...f})));
	const own = createIndex(all);
	const char = fighter({}, {subclasses: {"fighter|tst": "fighter|tst|oak|hb"}, ...more});
	const {resources} = evaluate(char, own).sheet;
	char.state.resourcesUsed = Object.fromEntries(resources.filter(r => used.includes(r.name)).map(r => [r.id, 1]));
	const actor = JSON.parse(JSON.stringify(exportFoundryActor(char, evaluate(char, own), own)));
	return {actor, resources, used: char.state.resourcesUsed, back: importFoundryActor(actor, own).char.state.resourcesUsed};
}
const ONCE = "Once you use this feature, you can't use it again until you finish a long rest.";

test("round trip: the counter of a feature that only another feature names has an item", () => {
	const {actor, used, back} = oakFile([{name: "Leaf Storm", entries: [ONCE]}, {name: "Bark", entries: ["No uses."]}], {used: ["Leaf Storm", "Second Wind"]});
	assert.deepEqual(itemOf(actor, "Leaf Storm").system.uses, {max: "1", spent: 1, recovery: [{period: "lr", type: "recoverAll"}]});
	assert.deepEqual(itemOf(actor, "Leaf Storm").system.type, {value: "subclass", subtype: ""});
	assert.equal(Object.keys(used).length, 2);
	assert.deepEqual(back, used);
	// A feature without a counter has no item, and no counter is there twice.
	assert.equal(itemOf(actor, "Bark"), undefined);
	assert.equal(actor.items.filter(i => i.name === "Leaf Storm").length, 1);
	assert.deepEqual(withUses(actor), ["Action Surge", "Leaf Storm", "Second Wind"]);
});

test("export: a counter stays at the feature of the list when a named feature has the same name", () => {
	const {actor, resources, used, back} = oakFile([{name: "Second Wind", entries: ["More of it."]}], {used: ["Second Wind"]});
	assert.equal(resources.filter(r => r.name === "Second Wind").length, 1);
	assert.deepEqual(actor.items.filter(i => i.name === "Second Wind").map(i => [i.system.type.value, i.system.uses.spent]), [["class", 1]]);
	assert.deepEqual(back, used);
});

test("round trip: own counters with the name of a feature come back", () => {
	const c = barbarian({"custom:t": 2}, {customResources: [own("t", "Fast Movement", 4, "short")]});
	const {char} = importFoundryActor(exportJson(c), idx);
	assert.deepEqual(char.state.resourcesUsed, {"custom:t": 2});
});

test("import: a file without uses gives no spent uses", () => {
	const actor = exportJson(fighter({[SECOND_WIND]: 2}));
	for (const it of actor.items) delete it.system.uses;
	assert.deepEqual(importFoundryActor(actor, idx).char.state.resourcesUsed, {});
});

test("import: a file from another source gives spent uses by the names of its features", () => {
	const actor = exportJson(fighter({[SECOND_WIND]: 2}));
	delete actor.flags[FOUNDRY_FLAG];
	for (const it of actor.items) delete it.flags;
	itemOf(actor, "Second Wind").system.uses.max = "@scale.fighter.second-wind";
	assert.deepEqual(importFoundryActor(actor, idx).char.state.resourcesUsed, {[SECOND_WIND]: 2});
});

test("import: bad uses are ignored or cut to the maximum", () => {
	const base = exportJson(fighter());
	const used = edit => {
		const actor = structuredClone(base);
		edit(itemOf(actor, "Second Wind").system, actor);
		return importFoundryActor(actor, idx).char.state.resourcesUsed;
	};
	for (const uses of [null, 5, "x", [], {}, {spent: null}, {spent: -3}, {spent: "many"}, {spent: {a: 1}}, {spent: [2]}, {spent: 0.5}, JSON.parse('{"__proto__": {"spent": 2}}')]) {
		assert.deepEqual(used(system => { system.uses = uses; }), {}, JSON.stringify(uses));
	}
	assert.deepEqual(used(system => { system.uses = {spent: 1e30}; }), {[SECOND_WIND]: 3});
	for (const type of [null, 7, [], {value: {a: 1}}]) used(system => Object.assign(system, {type, uses: {spent: 1}}));
	// Many items of one name count once.
	assert.deepEqual(used((system, actor) => {
		system.uses = {spent: 1, recovery: Array.from({length: 20000}, () => ({period: "sr"}))};
		for (let i = 0; i < 600; ++i) actor.items.push({type: "feat", name: "Second Wind", system: {type: {value: "class"}, uses: {spent: 3}}});
	}), {[SECOND_WIND]: 1});
});
