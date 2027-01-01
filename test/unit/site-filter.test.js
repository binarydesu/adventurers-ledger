// The filter of the 5etools site over a list of the Ledger (static/site-filter.js), with a stand-in for the site.
import test from "node:test";
import assert from "node:assert/strict";
import {activeValues, createSiteFilter, harmless, hasSiteFilter, sameChoice} from "../../client/src/backend/static/site-filter.js";
import {familiarPreset} from "../../client/src/lib/monster-list.js";

globalThis.document = {createElement: () => ({})};
await import("../static/fake-filter.js");

const spell = (name, level, more = {}) => ({name, source: "TST", level, school: "V", components: {v: true}, ...more});
const row = entity => ({key: `${entity.name}|${entity.source}`.toLowerCase(), entity});
const loaded = [];
const make = (kind, entities, known, more = {}) => {
	globalThis.testEntries = {"spells.html": kind === "spell" ? known : [], "bestiary.html": kind === "monster" ? known : []};
	return createSiteFilter({kind, rows: entities.map(row), entryOf: r => r.entity, load: async script => void loaded.push(script), ...more});
};
const shown = (filter, entities) => entities.filter(e => filter.now().passes(row(e))).map(e => e.name);

test("the site has a filter only for its kinds, and only with all its parts", () => {
	assert.equal(hasSiteFilter("spell"), true);
	for (const kind of ["toString", undefined, "weapon"]) assert.equal(hasSiteFilter(kind), false);
	assert.equal(hasSiteFilter("spell", {...globalThis, DataLoader: undefined}), false);
});

for (const [ruleset, other] of [["2014", "2024"], ["2024", "2014"]]) test(`${ruleset}: the filter starts with every entry of these rules`, async () => {
	const entities = [spell("Old Bolt", 1, {reprintedAs: ["Bolt|TST"]}), spell("Bolt", 1), spell("Storm", 3)];
	const filter = await make("spell", entities, entities, {versions: {all: ["2014", "2024"], start: ruleset}});
	assert.deepEqual(loaded.splice(0), ["js/filter-common.js", "js/filter-spells.js"]);
	// The site alone hides an entry with a newer print. That takes most of the 2014 rules away.
	assert.deepEqual(shown(filter, entities), ["Old Bolt", "Bolt", "Storm"]);
	assert.deepEqual(filter.now().rules, {[ruleset]: "in"});
	assert.deepEqual(filter.now().active, {}, "the version is not a choice of the user");
	filter.set({rules: {[other]: "in"}});
	assert.deepEqual(filter.now().rules, {[other]: "in"});
	filter.allRules();
	assert.equal(filter.now().rules, undefined);
});

test("a choice in the window filters the list, and the number of groups is right with and without the rules", async () => {
	const entities = [spell("Bolt", 1), spell("Storm", 3)];
	for (const versions of [null, {all: ["2014", "2024"], start: "2024"}]) {
		const filter = await make("spell", entities, entities, {versions});
		let calls = 0;
		filter.listen(() => calls++);
		globalThis.testBox.filters.find(f => f.header === "Level").state[3] = 1;
		globalThis.testBox.fireChangeEvent();
		assert.equal(calls, 1);
		assert.deepEqual(shown(filter, entities), ["Storm"]);
		assert.deepEqual(filter.now().active, {Level: {3: 1}});
	}
});

test("homebrew that the site cannot read stays in the list", async () => {
	const odd = {name: "Odd", source: "HB", level: 2};
	const own = spell("Own", 2, {source: "HB"});
	const filter = await make("spell", [odd, own], []);
	globalThis.testBox.filters.find(f => f.header === "Source").state.HB = 2;
	assert.deepEqual(shown(filter, [odd, own]), ["Odd"]);
	filter.add([row(spell("Later", 4, {source: "NEW"}))]);
	assert.ok(globalThis.testBox.filters.find(f => f.header === "Source").items.includes("NEW"));
});

test("an entry of a party brings no HTML and no tag into the filter of the site", async () => {
	const bad = "<img src=x onerror=alert(1)>";
	await make("spell", [spell("Bad", 1, {source: bad, school: `{@link x|javascript:1}"`})], []);
	const values = globalThis.testBox.filters.flatMap(f => f.items).join("");
	assert.doesNotMatch(values, /[<>"{}]/);
	assert.deepEqual(harmless({a: ["Tasha's <b>", 2, null], "<i>": true}), {a: ["Tasha's  b ", 2, null], " i ": true});
});

test("the limits of Wild Shape are in the filter of the site", async () => {
	const beast = (name, cr, speed = {walk: 30}, type = "beast") => ({name, source: "TST", cr, speed, type});
	const known = [beast("Mock Bear", "1"), beast("Mock Rat", "1/8"), beast("Mock Hawk", "0", {walk: 10, fly: 60}), beast("Mock Giant", "1", {walk: 40}, "giant"), beast("Mock Rex", "8")];
	// The list of the Ledger has less than the site, and an NPC of the DM is only there.
	const npc = {name: "Own Wolf", source: "NPC", cr: "1/4", type: ["beast"], sizes: ["M"]};
	const entities = [...known.map(({name, source}) => ({name, source})), npc];
	const filter = await make("monster", entities, known);
	filter.set({type: {beast: "in"}, move: {fly: "out"}, cr: {from: null, to: 1}});
	assert.deepEqual(shown(filter, entities), ["Mock Bear", "Mock Rat", "Own Wolf"]);
	const preset = filter.now().active;
	filter.set();
	assert.deepEqual(filter.now().active, {});
	assert.equal(shown(filter, entities).length, 6);
	filter.set({type: {beast: "in"}, move: {fly: "out"}, cr: {to: 1}});
	assert.equal(sameChoice(filter.now().active, preset), true);
});

test("the forms of a familiar are in the filter of the site, in both rules versions", async () => {
	const form = (name, cr, more) => ({name, source: "TST", cr, speed: {walk: 30}, type: "beast", ...more});
	const known = [
		form("Mock Owl", "0", {familiar: true}), form("Mock Newt", "0"), form("Mock Imp", "1", {type: "fiend", familiar: true}),
		form("Mock Newts", "0", {type: {type: "beast", swarmSize: "T"}}),
	];
	const filter = await make("monster", known, known);
	filter.set(familiarPreset("2014", new Set()));
	assert.deepEqual(shown(filter, known), ["Mock Owl", "Mock Imp"]);
	filter.set(familiarPreset("2024", new Set()));
	assert.deepEqual(shown(filter, known), ["Mock Owl", "Mock Newt"]);
	filter.set();
	assert.equal(shown(filter, known).length, 4);
	// A form that only a feature of the character names has the word in its row.
	const plain = {...row(known[1]), values: {misc: ["Familiar"]}};
	filter.add([{...plain, key: "by a feature"}]);
	filter.set(familiarPreset("2024", new Set(["mock newt|tst"])));
	assert.equal(filter.now().passes({...plain, key: "by a feature"}), true);
	assert.deepEqual(shown(filter, known), ["Mock Owl", "Mock Imp"]);
});

test("only what the user chose is active", () => {
	assert.deepEqual(activeValues({
		_filtersActive: {}, Level: {3: 1, 1: 2, 2: 0, _isActive: true, _totals: 3}, School: {V: 0, _isActive: false}, Range: {isMinVal: true, isMaxVal: true, min: 0, max: 9},
		Cost: {isMinVal: false, isMaxVal: true, min: 2, max: 9},
	}), {Level: {1: 2, 3: 1}, Cost: {min: 2, max: 9}});
});
