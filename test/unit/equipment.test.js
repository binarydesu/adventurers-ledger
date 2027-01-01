import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {equipmentTypeOptions} from "../../shared/engine/items.js";
import {humanizeEquipmentType, applyStartingEquipment, equipmentLines, grantChoices, mergeReloadSizes, repairItemRefs, toolPicks} from "../../shared/engine/equipment.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

test("equipmentType: a gaming set that 5etools keeps in items.json (not in the base items) is offered", () => {
	// In the 5etools data the gaming sets are normal items, so the lookup must read both lists.
	assert.ok(!idx.baseitems.has("test dice set|tst"), "the fixture keeps the set only in the items list");
	const options = equipmentTypeOptions(idx, "2024", "setGaming");
	assert.ok(options.includes("test dice set|tst"), options.join(", "));
	assert.ok(options.includes("dice set|tst"), "a gaming set in the base items still counts");
});

test("equipmentType: the ruleset filter applies to items from items.json too", () => {
	assert.ok(!equipmentTypeOptions(idx, "2014", "setGaming").includes("test dice set|tst"), "an item of the 2024 rules is hidden in a 2014 build");
});

test("equipmentType: magic items never fill a placeholder for a plain item", () => {
	for (const type of ["setGaming", "focusSpellcastingArcane", "weaponMartial", "weaponSimple", "instrumentMusical", "toolArtisan"]) {
		const keys = equipmentTypeOptions(idx, "2024", type);
		assert.equal(keys.length > 0, !["instrumentMusical", "toolArtisan"].includes(type), `${type} has options in the test data`);
		for (const key of keys) {
			const it = idx.baseitems.get(key) || idx.items.get(key);
			assert.ok(!it.rarity || it.rarity === "none", `${type}: ${key} has rarity ${it.rarity}`);
		}
	}
});

test("tool choice: each tool has a short text of what it does and the key of its item", () => {
	const c = {
		...newCharacter({ruleset: "2024"}),
		species: {key: "testling|tst"},
		background: {key: "sentinel|tst"},
		levels: [{class: "fighter|tst", hp: null}],
	};
	const choice = evaluate(c, idx).choices.find(d => d.id === "bg:tool:0");
	assert.ok(choice, "the background asks for a tool");
	const dice = choice.options.find(o => o.value === "test dice set");
	assert.ok(dice, choice.options.map(o => o.value).join(", "));
	assert.match(dice.summary, /dice for games of chance/);
	assert.equal(dice.itemKey, "test dice set|tst");
	for (const o of choice.options) assert.ok(o.summary === undefined || typeof o.summary === "string");
});

test("equipmentType: an unknown placeholder gives no options and does not throw", () => {
	assert.deepEqual(equipmentTypeOptions(idx, "2024", "nope"), []);
	assert.deepEqual(equipmentTypeOptions(idx, "2024", "__proto__"), []);
	assert.deepEqual(equipmentTypeOptions(idx, "2024", "constructor"), []);
});

test("equipmentType: the label reads as words", () => {
	assert.equal(humanizeEquipmentType("setGaming"), "Set gaming");
	assert.equal(humanizeEquipmentType("weaponSimpleMelee"), "Weapon simple melee");
	assert.equal(humanizeEquipmentType(""), "");
	assert.equal(humanizeEquipmentType(undefined), "");
});

// Some data has an item reference in a text field of the starting equipment: {"special": "dagger|tst"}.
const specials = [{_: [{special: "dagger|tst", quantity: 2}, {special: "no such thing (20)|tst"}, {special: "Dragonmarked Signet"}]}];

test("starting equipment: a reference in a text field becomes the item", () => {
	const out = applyStartingEquipment(newCharacter({ruleset: "2024"}), idx, specials, {}, {autoEquip: false});
	assert.deepEqual(out.inventory.map(e => [e.ref || e.custom.name, e.qty]), [["dagger|tst", 2], ["No Such Thing (20)", 1], ["Dragonmarked Signet", 1]]);
});

test("stored own items whose name is such a reference become the item, everything else stays", () => {
	const own = (id, custom, extra = {}) => ({id, custom, qty: 1, equipped: true, attuned: false, ...extra});
	const char = {...newCharacter({ruleset: "2024"}), inventory: [
		own("a", {name: "dagger|tst", description: null}, {container: "z"}),
		own("b", {name: "no such thing|tst", description: null}),
		own("c", {name: "dagger|tst", description: "my own text"}),
		own("d", {name: "Dragonmarked Signet", description: null}),
	]};
	const fixed = repairItemRefs(char, idx);
	assert.deepEqual(fixed.inventory[0], {id: "a", ref: "dagger|tst", qty: 1, equipped: true, attuned: false, container: "z"});
	assert.deepEqual(fixed.inventory.slice(1), char.inventory.slice(1));
	assert.equal(repairItemRefs(fixed, idx), fixed, "a second run changes nothing and returns the same document");
});

test("starting equipment: the tool of the background is not asked again", () => {
	const source = [{A: [{equipmentType: "setGaming"}, {item: "dagger|tst"}]}];
	const decision = value => ({id: "bg:tool:0", labelKey: "choice.tool", origin: {type: "background"}, value});
	const picks = (ruleset, choices, type = "background") => ({...toolPicks(idx, ruleset, source, choices, type)});
	assert.deepEqual(picks("2024", [decision(["test dice set"])]), {"0:0:0": {item: "test dice set|tst", fixed: true}});
	assert.deepEqual(picks("2024", [decision([])]), {}, "no tool chosen yet");
	assert.deepEqual(picks("2024", [decision(["test dice set"])], "class"), {}, "the tool of the background is not for the class");
	const old = {...idx, items: new Map([["old dice|ts1", {name: "Old Dice", source: "TS1", type: "GS", edition: "classic"}]])};
	assert.deepEqual({...toolPicks(old, "2014", source, [decision(["old dice"])], "background")}, {"0:0:0": {item: "old dice|ts1", fixed: false}}, "the 2014 rules leave the choice open");
	assert.equal(picks("2024", [decision(["dice set", "test dice set"])])["0:0:0"].fixed, false, "with two tools, the player chooses one");
});

test("starting equipment: one item of several types", () => {
	const [{options: [{grants}]}] = equipmentLines([{A: [{equipmentTypes: ["setGaming", "weaponSimple"]}]}]);
	assert.deepEqual(grants, [{equipmentTypes: ["setGaming", "weaponSimple"], qty: 1}]);
	const items = grantChoices(idx, "2024", grants[0]);
	assert.ok(items.includes("dice set|tst") && items.includes("dagger|tst"), items.join(", "));
	assert.deepEqual(equipmentLines([{A: [{equipmentTypes: []}, {equipmentTypes: [7, null]}]}])[0].options[0].grants, []);
});

test("equipmentType: the category and the kind of a weapon both count", () => {
	const sling = {name: "Test Sling", source: "TST", edition: "one", type: "R|TST", rarity: "none", weaponCategory: "simple", weapon: true};
	const own = {...idx, baseitems: new Map(idx.baseitems).set("test sling|tst", sling)};
	const options = type => equipmentTypeOptions(own, "2024", type);
	assert.deepEqual([options("weaponSimpleRanged"), options("weaponMartialRanged"), options("weaponSimpleMelee"), options("weaponMartialMelee")], [["test sling|tst"], ["longbow|tst"], ["dagger|tst"], ["longsword|tst"]]);
});

/** An index with weapons that 5etools keeps once per reload number, and with weapons that only look like them. */
function repeaterIndex (...weapons) {
	return {idx: {baseitems: new Map(weapons.map(w => [`${w.name}|${w.source}`.toLowerCase(), w])), items: new Map()},
		keys: weapons.map(w => `${w.name}|${w.source}`.toLowerCase()).sort()};
}
const repeater = (reload, more = {}) => ({name: `Test Repeater (${reload})`, source: "TSH", type: "R", weaponCategory: "simple", dmg1: "1d8", reload, value: reload * 100, ...more});

test("reload sizes: weapons that differ only in the reload number are one entry, smallest first", () => {
	const {idx, keys} = repeaterIndex(repeater(10), repeater(2), repeater(3));
	assert.deepEqual(mergeReloadSizes(idx, keys), [{name: "Test Repeater", sizes: [
		{key: "test repeater (2)|tsh", reload: 2}, {key: "test repeater (3)|tsh", reload: 3}, {key: "test repeater (10)|tsh", reload: 10},
	]}]);
});

test("reload sizes: a number in brackets alone does not join different weapons", () => {
	const cases = {
		"other damage": [repeater(2), repeater(3, {dmg1: "1d10"})],
		"other book": [repeater(2), repeater(3, {source: "TSO"})],
		"no reload number": [repeater(2, {reload: undefined}), repeater(3, {reload: undefined})],
		"the number is not the reload number": [repeater(2), repeater(3, {reload: 6})],
	};
	for (const [what, weapons] of Object.entries(cases)) {
		const {idx, keys} = repeaterIndex(...weapons);
		assert.deepEqual(mergeReloadSizes(idx, keys).map(e => e.sizes.map(s => s.key)), keys.map(k => [k]), what);
	}
});

test("reload sizes: one size alone keeps its full name", () => {
	const {idx, keys} = repeaterIndex(repeater(4));
	assert.deepEqual(mergeReloadSizes(idx, keys), [{name: "Test Repeater (4)", sizes: [{key: "test repeater (4)|tsh", reload: 4}]}]);
});
