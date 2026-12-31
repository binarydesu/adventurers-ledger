// The counters of a character, straight from plain values: no index and no complete character.
import {test} from "node:test";
import assert from "node:assert/strict";
import {buildCounters, chargeId, counterOwner} from "../../shared/engine/counters.js";

const counters = values => buildCounters({ruleset: "2024", mod: {str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0}, pb: 2, totalLevel: 1, ...values});
/** A class with one table of these columns. Each row of the table has the cells of one level. */
const classRow = (name, level, colLabels, rows, extra = {}) => ({key: `${name.toLowerCase()}|tst`, level, cls: {name, classTableGroups: [{colLabels, rows}]}, ...extra});
const feature = (name, cls, extra = {}) => ({name, origin: "class", cls, classKey: `${cls}|tst`, ...extra});

test("a character without a source has no counters", () => {
	assert.deepEqual(counters({}), []);
});

test("a column of the class table gives the number of the class level", () => {
	const barbarian = level => classRow("Barbarian", level, ["Features", "{@b Rages}"], [["", 2], ["", "3"], ["", {value: 4}], ["", "Unlimited"], ["", "—"], ["", -1]]);
	const at = (level, ruleset) => counters({ruleset, classes: [barbarian(level)]});
	assert.deepEqual(at(1, "2024"), [{id: "res:barbarian|tst:rages", name: "Rages", max: 2, recharge: "short1", origin: {type: "class", name: "Barbarian", classKey: "barbarian|tst"}}]);
	assert.deepEqual([at(2, "2014")[0].max, at(2, "2014")[0].recharge], [3, "long"], "the 2014 rules give nothing back on a short rest");
	assert.equal(at(3, "2024")[0].max, 4);
	assert.deepEqual(at(4, "2024"), [{id: "res:barbarian|tst:rages", name: "Rages", max: 0, unlimited: true, recharge: "short1", origin: {type: "class", name: "Barbarian", classKey: "barbarian|tst"}}]);
	assert.deepEqual([at(5, "2024"), at(6, "2024"), at(7, "2024")], [[], [], []], "no number, a negative one, and no row for the level");
});

test("a column of the subclass table counts for its class", () => {
	const subclass = {subclassTableGroups: [{colLabels: ["Superiority Dice"], rows: [[4]]}]};
	assert.deepEqual(counters({classes: [classRow("Fighter", 1, ["Second Wind"], [[2]], {subclass})]}).map(r => [r.id, r.max, r.recharge]), [
		["res:fighter|tst:second-wind", 2, "short1"],
		["res:fighter|tst:superiority-dice", 4, "short"],
	]);
});

test("a feature gives the uses of the curated rule at the level of its class", () => {
	const uses = (level, mod = {cha: 3}) => counters({classes: [{key: "bard|tst", level, cls: {name: "Bard"}}], features: [feature("Bardic Inspiration", "bard"), feature("Unknown", "bard")], mod, totalLevel: 20});
	assert.deepEqual(uses(4), [{id: "res:bardic-inspiration:bard|tst", name: "Bardic Inspiration", max: 3, recharge: "long", origin: {type: "class", name: "Bardic Inspiration", classKey: "bard|tst"}}]);
	assert.equal(uses(5)[0].recharge, "short");
	assert.equal(uses(4, {cha: -1})[0].max, 1, "at least one use");
});

test("the dice of a psionic subclass follow the level of its class, only with the 2024 rules", () => {
	const dice = (cls, level, ruleset = "2024") => counters({ruleset, classes: [{key: `${cls}|tst`, level, cls: {name: cls}}], features: [feature("Psionic Power", cls)], pb: 6, totalLevel: 20});
	for (const cls of ["fighter", "rogue"]) {
		assert.deepEqual(dice(cls, 3), [{id: `res:psionic-energy-dice:${cls}|tst`, name: "Psionic Energy Dice", max: 4, recharge: "short1", origin: {type: "class", name: "Psionic Power", classKey: `${cls}|tst`}}]);
		assert.deepEqual([4, 5, 8, 9, 12, 13, 16, 17, 20].map(level => dice(cls, level)[0].max), [4, 6, 6, 8, 8, 10, 10, 12, 12]);
		assert.deepEqual(dice(cls, 5, "2014"), []);
	}
	assert.deepEqual(dice("wizard", 5), []);
});

test("a feature with an unusual text has the uses of its row, only in the rules that have it", () => {
	const usesOf = (name, cls, level, ruleset) => counters({ruleset, classes: [{key: `${cls}|tst`, level, cls: {name: cls}}], features: [feature(name, cls)], totalLevel: level})
		.map(r => [r.name, r.max, r.recharge]);
	for (const ruleset of ["2014", "2024"]) {
		assert.deepEqual([2, 13, 14].map(level => usesOf("Portent", "wizard", level, ruleset)[0]), [["Portent", 2, "long"], ["Portent", 2, "long"], ["Portent", 3, "long"]]);
	}
	assert.deepEqual(usesOf("Divine Intervention", "cleric", 10, "2014"), [["Divine Intervention", 1, "long"]]);
	assert.deepEqual(usesOf("Wild Resurgence", "druid", 5, "2024"), [["Wild Resurgence (Spell Slot)", 1, "long"]]);
	assert.deepEqual(usesOf("Wild Resurgence", "druid", 5, "2014"), []);
	assert.deepEqual(usesOf("Archdruid", "druid", 20, "2024"), [["Nature Magician", 1, "long"]]);
	assert.deepEqual(usesOf("Archdruid", "druid", 20, "2014"), []);
});

test("a feature without a class counts with the proficiency bonus and the rules year", () => {
	const breath = ruleset => counters({ruleset, features: [{name: "Breath Weapon", origin: "species", cls: null, classKey: null}], pb: 4});
	assert.deepEqual(breath("2024"), [{id: "res:breath-weapon:species", name: "Breath Weapon", max: 4, recharge: "long", origin: {type: "species", name: "Breath Weapon"}}]);
	assert.deepEqual([breath("2014")[0].max, breath("2014")[0].recharge], [1, "short"]);
});

test("a trait of a species with uses of its own in the text does not get the uses of the core book", () => {
	const usesOf = (name, ruleset, ...entries) => {
		const [{id, max, recharge}] = counters({ruleset, features: [{name, origin: "species", cls: null, classKey: null, entries}], pb: 4});
		return [id, max, recharge];
	};
	const often = "You can use this trait a number of times equal to your proficiency bonus, and you regain all expended uses when you finish a long rest.";
	const once = "Once you use this trait, you can't use it again until you finish a short or long rest.";
	assert.deepEqual(usesOf("Breath Weapon", "2014", often), ["res:breath-weapon:species", 4, "long"]);
	assert.deepEqual(usesOf("Breath Weapon", "2014", once), ["res:breath-weapon:species", 1, "short"]);
	assert.deepEqual(usesOf("Breath Weapon", "2024", "You breathe sparks."), ["res:breath-weapon:species", 4, "long"], "without a limit in the text, the rule counts");
	assert.deepEqual(usesOf("Stone's Endurance", "2014", once), ["res:stone-s-endurance:species", 1, "short"]);
	assert.deepEqual(usesOf("Stone's Endurance", "2024", often), ["res:stone-s-endurance:species", 4, "long"]);
});

test("a trait keeps the number of its text when another trait spends its uses", () => {
	const trait = (name, entry) => ({name, origin: "species", cls: null, classKey: null, entries: [entry]});
	const own = "You can use this trait a number of times equal to your proficiency bonus, and you regain all expended uses when you finish a long rest.";
	const other = "You can use this trait once per long rest, but may use it again by expending a use of your Breath Weapon.";
	for (const ruleset of ["2014", "2024"]) {
		const features = [trait("Breath Weapon", own), trait("Fog Breath", other)];
		assert.deepEqual(counters({ruleset, features, pb: 4}).map(c => [c.name, c.max, c.recharge]), [["Breath Weapon", 4, "long"]]);
	}
});

test("a class has one counter of a name, and the table comes before the feature", () => {
	const features = [feature("Channel Divinity", "cleric"), feature("Channel Divinity", "paladin"), feature("Channel Divinity", "paladin")];
	const classes = [classRow("Cleric", 1, ["Channel Divinity"], [[2]]), {key: "paladin|tst", level: 3, cls: {name: "Paladin"}}];
	assert.deepEqual(counters({ruleset: "2014", classes, features}).map(r => [r.id, r.max]), [["res:cleric|tst:channel-divinity", 2]], "two classes share this counter in the 2014 rules");
	const druid = [classRow("Druid", 1, ["Wild Shape"], [["Unlimited"]])];
	assert.deepEqual(counters({ruleset: "2014", classes: druid, features: [feature("Wild Shape", "druid")]}).map(r => [r.id, r.unlimited]), [["res:druid|tst:wild-shape", true]]);
});

test("a free spell with limited uses has a counter, and the others have none", () => {
	const origin = {type: "species", name: "Testling"};
	const spell = (name, uses, kind = "innate") => ({key: `${name.toLowerCase()}|tst`, name, kind, uses, origin});
	const granted = [
		spell("Veil", {per: "long", count: 2}), spell("Bolt", {per: "rest"}), spell("Veil", {per: "long", count: 1}),
		spell("Points", {per: "resource", count: 2}), spell("Will", {}), spell("None", null), spell("Known", {per: "long"}, "known"),
	];
	assert.deepEqual(counters({granted}), [
		{id: "res:spell:veil-tst", name: "Veil", max: 2, recharge: "long", origin: {type: "species", name: "Testling", spell: "veil|tst"}},
		{id: "res:spell:bolt-tst", name: "Bolt", max: 1, recharge: "short", origin: {type: "species", name: "Testling", spell: "bolt|tst"}},
	]);
});

test("each item with charges has a counter, and equal names get a number", () => {
	const item = {name: "Lamp", charges: 5, recharge: "dawn", rechargeAmount: "{@dice 1d4 + 1}"};
	const inventory = [
		{entry: {id: "a"}, item}, {entry: {id: "b"}, item},
		{entry: {id: "c", attuned: false}, item: {...item, reqAttune: true}},
		{entry: {id: "d", attuned: true}, item: {name: "Rod", displayName: "My rod", charges: 3, reqAttune: true}},
		{entry: {id: "e"}, item: {name: "Rope"}},
	];
	assert.deepEqual(counters({inventory}), [
		{id: "item:a", name: "Lamp (1)", max: 5, recharge: "day", amount: "1d4+1", origin: {type: "item", name: "Lamp", entryId: "a"}},
		{id: "item:b", name: "Lamp (2)", max: 5, recharge: "day", amount: "1d4+1", origin: {type: "item", name: "Lamp", entryId: "b"}},
		{id: "item:d", name: "My rod", max: 3, recharge: "none", origin: {type: "item", name: "My rod", entryId: "d"}},
	]);
	assert.equal(chargeId("a"), "item:a");
});

test("an own counter keeps its values inside the limits", () => {
	const own = [{id: "r1", name: "Luck", max: 3, recharge: "short"}, {id: "r2", name: "n".repeat(80), max: 5000, recharge: "never"}, {id: "r3", name: "Broken", max: "many"}, {id: "r1", name: "Again", max: 1}, {name: "No id", max: 1}, null];
	assert.deepEqual(counters({own}), [
		{id: "custom:r1", name: "Luck", max: 3, recharge: "short", origin: {type: "custom"}},
		{id: "custom:r2", name: "n".repeat(60), max: 999, recharge: "long", origin: {type: "custom"}},
		{id: "custom:r3", name: "Broken", max: 1, recharge: "long", origin: {type: "custom"}},
	]);
});

test("an id says whether the counter belongs to an item, to an own counter or to the rules", () => {
	assert.deepEqual(counterOwner(chargeId("a:b")), {type: "item", id: "a:b"});
	assert.deepEqual(counterOwner("custom:r1"), {type: "custom", id: "r1"});
	assert.deepEqual(["res:spell:veil-tst", "res:barbarian|tst:rages", "items", ""].map(counterOwner), [null, null, null, null]);
});

test("Flash of Genius of the 2024 artificer comes back on a short rest at higher levels", () => {
	const ring = attuned => [{entry: {id: "a", attuned}, item: {name: "Ring", reqAttune: true}}];
	const flash = (level, source = "efa", inventory = []) => {
		const key = `artificer|${source}`;
		return counters({classes: [{key, level, cls: {name: "Artificer"}}], features: [{...feature("Flash of Genius", "artificer"), classKey: key}], mod: {int: 4}, totalLevel: 20, inventory}).map(r => [r.id, r.max, r.recharge]);
	};
	const id = "res:flash-of-genius:artificer|efa";
	assert.deepEqual([flash(7), flash(13), flash(14), flash(19, "efa", ring(true))], [[[id, 4, "long"]], [[id, 4, "long"]], [[id, 4, "short1"]], [[id, 4, "short1"]]]);
	assert.deepEqual(flash(20, "efa", ring(true)), [[id, 4, "short"]], "all uses, with an attuned item");
	assert.deepEqual([flash(20)[0][2], flash(20, "efa", ring(false))[0][2]], ["short1", "short1"], "one use without an attuned item");
	assert.deepEqual([flash(14, "tce")[0][2], flash(20, "tce", ring(true))[0][2]], ["long", "long"]);
});

test("features with limits that no text reader understands have their counters", () => {
	const of = (name, cls, level, ruleset = "2014") => counters({
		ruleset, classes: [{key: `${cls}|tst`, level, cls: {name: cls}}], features: [feature(name, cls)], mod: {int: 3}, pb: 3, totalLevel: level,
	}).map(r => [r.name, r.max, r.recharge]);
	for (const ruleset of ["2014", "2024"]) {
		assert.deepEqual(of("Spell-Storing Item", "artificer", 11, ruleset), [["Spell-Storing Item", 6, "long"]]);
		assert.deepEqual(of("Manifest Mind", "wizard", 6, ruleset), [["Manifest Mind", 1, "long"], ["Manifest Mind: Cast From Its Space", 3, "long"]]);
		assert.deepEqual([1, 5, 6].map(level => of("Lunar Embodiment", "sorcerer", level, ruleset)[0][1]), [1, 1, 3]);
	}
	const weak = counters({classes: [{key: "artificer|tst", level: 11, cls: {name: "artificer"}}], features: [feature("Spell-Storing Item", "artificer")], mod: {int: 0}});
	assert.equal(weak[0].max, 2, "at least two uses");
});
