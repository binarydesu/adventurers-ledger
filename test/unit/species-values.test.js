// Values that the engine reads from a species: natural armor from the text of a trait, and the kinds of speed.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {exportFoundryActor} from "../../shared/foundry.js";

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
	for (const text of ["Your hide gives you a +3 bonus to Armor Class.", "Until you emerge, you gain a +4 bonus to your Armor Class."]) {
		assert.deepEqual(ac(withTrait(text)).candidates, [{label: "unarmored", value: 12}], text);
	}
});

test("the Foundry export has the natural armor", () => {
	const index = withTrait("Your base Armor Class is 13 + your Dexterity modifier.", "Armored Casing");
	const actor = exportFoundryActor(hero(), evaluate(hero(), index), index);
	assert.deepEqual(actor.system.attributes.ac, {calc: "flat", flat: 15});
});
