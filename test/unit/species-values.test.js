// Values that the engine reads from a species: natural armor from the text of a trait, and the kinds of speed.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";

let idx;
before(async () => { ({idx} = await fixtureIndex()); });

/** The index with one more species. */
const withSpecies = fields => ({...idx, races: new Map(idx.races).set("shellfolk|hb", {name: "Shellfolk", source: "HB", size: ["M"], speed: 30, entries: [], ...fields})});
const hero = (worn = [], ruleset = "2014") => ({
	...newCharacter({ruleset, name: "Shell"}), abilities: {method: "manual", base: {str: 10, dex: 14, con: 16, int: 10, wis: 10, cha: 10}},
	species: {key: "shellfolk|hb"}, levels: [{class: "fighter|tst", hp: null}], inventory: worn.map((ref, i) => ({id: `i${i}`, ref, qty: 1, equipped: true, attuned: true})),
});

const withTrait = (text, name = "Natural Armor") => withSpecies({entries: [{type: "entries", name, entries: [text]}]});
const ac = (index, ...rest) => evaluate(hero(...rest), index).sheet.ac;

test("a trait that writes the armor class in long words gives natural armor", () => {
	for (const [name, text] of [
		["Armored Casing", "While you wear no armor, your base Armor Class is 13 + your Dexterity modifier."],
		["Chameleon Carapace", "Without armor, your shell gives you a base Armor Class of 13 + your Dexterity modifier."],
		["Natural Armor", "Your {@variantrule Armor Class|XPHB} equals your shell. Your armor class is 13 + your Dexterity modifier."],
	]) {
		for (const ruleset of ["2014", "2024"]) {
			const index = withTrait(text, name);
			const got = ac(index, [], ruleset);
			assert.deepEqual([got.value, got.label], [15, name], `${name} ${ruleset}`);
			assert.equal(ac(index, ["shield|tst"], ruleset).value, 17, "a shield counts too");
			assert.deepEqual(ac(index, ["leather armor|tst"], ruleset).candidates, [{label: "Leather Armor", value: 13}], "the text does not name worn armor");
		}
	}
	assert.equal(ac(withTrait("Your shell gives you a base Armor Class of 17.")).value, 17);
	assert.equal(ac(withTrait("Your Armor Class is 12 + your Constitution modifier.")).value, 15);
});

test("a bonus to the armor class is no natural armor", () => {
	assert.deepEqual(ac(withTrait("Your hide gives you a +3 bonus to Armor Class.")).candidates, [{label: "unarmored", value: 15}]);
	assert.deepEqual(ac(withTrait("Until you emerge, you gain a +4 bonus to your Armor Class.")).candidates, [{label: "unarmored", value: 12}]);
});

test("a formula without \"your\" before the ability, and one with \"is equal to\"", () => {
	const scales = withTrait("When you aren't wearing armor, your base AC is 13 + Dexterity modifier. You can use your natural armor to determine your AC if the armor you wear would leave you with a lower AC.");
	assert.deepEqual([[], ["shield|tst"], ["leather armor|tst"]].map(worn => ac(scales, worn).value), [15, 17, 15]);
	const grit = withTrait("You have resistance to fire damage. In addition, when you are wearing no armor, your AC is equal to 11 + your Dexterity modifier.", "Grit");
	assert.deepEqual([[], ["shield|tst"], ["leather armor|tst"]].map(worn => ac(grit, worn).value), [13, 15, 13]);
	assert.deepEqual(ac(grit, ["leather armor|tst"]).candidates, [{label: "Leather Armor", value: 13}]);
	assert.equal(ac(withTrait("You have a lot of it.", "Grit")).value, 12);
});

test("a bonus to the armor class counts beside worn armor, except where the text asks for no armor", () => {
	const values = text => [[], ["shield|tst"], ["leather armor|tst"]].map(worn => ac(withTrait(text), worn).value);
	for (const text of [
		"Your scales work as natural armor, granting you a +2 bonus to {@variantrule Armor Class|XPHB}.",
		"Your thick hide grants you a +2 bonus to your AC.", "You have a hard shell. You gain a +2 bonus to Armor Class.",
	]) assert.deepEqual(values(text), [14, 16, 15], text);
	for (const text of ["While you aren't wearing armor, you gain a +2 bonus to AC.", "You have a +2 bonus to AC when you are not wearing any armor."]) assert.deepEqual(values(text), [14, 16, 13], text);
	for (const text of ["You gain a +2 bonus to AC when you're not wearing heavy armor.", "While you aren't wearing heavy armor, you gain a +2 bonus to AC."]) {
		assert.deepEqual(values(text), [14, 16, 15], text);
		assert.equal(ac(withTrait(text), ["chain mail|tst"]).value, 16, "not with heavy armor");
	}
	assert.deepEqual(values("If your lineage grants you an ability that allows a saving throw, the DC equals 8 plus your Strength modifier. Your thick hide gives you a +2 bonus to Armor Class and Resistance to Fire damage."), [14, 16, 15]);
});

test("a bonus that needs an action, a time or a state does not count", () => {
	for (const text of [
		"As an action, you harden your skin. You gain a +2 bonus to AC. This lasts for 1 minute.", "While you are in water, you gain a +2 bonus to AC.",
		"You gain a +2 bonus to AC against ranged attacks.", "You gain a +2 bonus to AC if you do not move.", "You gain a +2 bonus to AC when you aren't wearing heavy armor or a shield.",
	]) assert.equal(ac(withTrait(text)).value, 12, text);
	const odd = withSpecies({entries: [{type: "entries", name: "Natural Armor", entries: "You gain a +2 bonus to AC."}, {type: "entries", name: "Natural Armor", entries: [null, 5, {type: "list"}]}]});
	assert.equal(ac(odd).value, 12, "a wrong type gives nothing");
});

test("the Foundry export has the natural armor", () => {
	const index = withTrait("Your base Armor Class is 13 + your Dexterity modifier.", "Armored Casing");
	const actor = exportFoundryActor(hero(), evaluate(hero(), index), index);
	assert.deepEqual(actor.system.attributes.ac, {calc: "flat", flat: 15});
});

const speed = (value, worn = [], index = withSpecies({speed: value})) => evaluate(hero(worn), index).sheet.speed;

test("only the known kinds of speed are speeds", () => {
	assert.deepEqual(speed({walk: 30, fly: 30, canHover: true}), {walk: 30, fly: 30});
	assert.deepEqual(speed({walk: 30, fly: true, canHover: true}), {walk: 30, fly: 30});
	assert.deepEqual(speed({canHover: true}), {walk: 30});
	assert.deepEqual(speed({walk: 25, hover: 40, alternate: {fly: [{number: 60}]}, choose: {number: 20}, constructor: 5}), {walk: 25});
});

test("a number, `true` and a number with a condition work for each kind of speed", () => {
	for (const kind of ["burrow", "climb", "fly", "swim"]) {
		assert.deepEqual(speed({walk: 35, [kind]: 20}), {walk: 35, [kind]: 20}, kind);
		assert.deepEqual(speed({walk: 35, [kind]: true}), {walk: 35, [kind]: 35}, kind);
		assert.deepEqual(speed({walk: 35, [kind]: {number: 50, condition: "(in the dark)"}}), {walk: 35, [kind]: 50}, kind);
	}
	assert.deepEqual(speed({walk: {number: 40, condition: "(on ice)"}, fly: true}), {walk: 40, fly: 40});
	assert.deepEqual(speed(25), {walk: 25});
	for (const odd of [null, "fast", [], {walk: "x", fly: [], swim: null, climb: "20"}]) assert.deepEqual(speed(odd), {walk: 30});
});

test("a species that hovers stays right with an item that changes all speeds", () => {
	const index = withSpecies({speed: {walk: 30, fly: 40, canHover: true}});
	index.items = new Map(idx.items).set("fast cloak|hb", {name: "Fast Cloak", source: "HB", rarity: "rare", wondrous: true, modifySpeed: {bonus: {"*": 10}}});
	assert.deepEqual(speed(null, ["fast cloak|hb"], index), {walk: 40, fly: 50});
	const char = hero(["fast cloak|hb"]);
	const actor = exportFoundryActor(char, evaluate(char, index), index);
	assert.deepEqual(actor.system.attributes.movement, {units: "ft", walk: 40, fly: 50});
});
