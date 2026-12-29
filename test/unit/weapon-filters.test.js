// Weapon proficiencies that the data gives as a filter, such as {all: {fromFilter: "type=martial weapon|property=light"}}.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
	// This file runs in its own process, so the changes of the index stay here. One weapon for each property and category.
	const add = (name, weaponCategory, property) => idx.baseitems.set(`${name}|tst`, {...idx.baseitems.get("longsword|tst"), name, weaponCategory, property});
	add("martial plain", "martial", []);
	add("martial finesse", "martial", ["F|TST"]);
	add("martial light", "martial", ["L|TST"]);
	add("martial heavy", "martial", ["H|TST"]);
	add("simple plain", "simple", []);
	add("simple light", "simple", ["L|TST"]);
	Object.freeze(Object.prototype); // as the server does
});

const WEAPONS = ["martial plain", "martial finesse", "martial light", "martial heavy", "simple plain", "simple light"];

/** Level 1 of a class that has only the given weapon proficiencies, with each weapon of the list equipped. */
function withWeapons (weaponProficiencies) {
	const wizard = idx.classes.get("wizard|tst");
	wizard.startingProficiencies = {...wizard.startingProficiencies, weaponProficiencies};
	return evaluate({
		...newCharacter({ruleset: "2024"}),
		levels: [{class: "wizard|tst", hp: null}],
		inventory: WEAPONS.map((name, i) => ({id: `w${i}`, ref: `${name}|tst`, qty: 1, equipped: true})),
	}, idx);
}
/** The names of the weapons that a filter makes proficient. */
const proficient = fromFilter => withWeapons([{all: {fromFilter}}]).sheet.attacks.filter(a => a.proficient && !a.unarmed).map(a => a.name);

test("a filter with two properties gives each weapon of the category that has one of them", () => {
	assert.deepEqual(proficient("type=martial weapon|property=finesse;light"), ["martial finesse", "martial light"]);
});

test("a filter with two categories gives both", () => {
	assert.deepEqual(proficient("type=simple weapon;martial weapon"), WEAPONS);
	assert.deepEqual(proficient("type=simple weapon;martial weapon|property=light"), ["martial light", "simple light"]);
});

test("a filter with one property, or with none, works as before", () => {
	assert.deepEqual(proficient("type=martial weapon|property=light"), ["martial light"]);
	assert.deepEqual(proficient("type=martial weapon"), ["martial plain", "martial finesse", "martial light", "martial heavy"]);
	assert.deepEqual(proficient("type=simple weapon|miscellaneous=mundane"), ["simple plain", "simple light"]);
	assert.deepEqual(proficient("property=light"), ["martial light", "simple light"], "no category: each weapon with the property");
});

test("an unknown property gives no weapon, and the known ones beside it still count", () => {
	assert.deepEqual(proficient("type=martial weapon|property=glowing"), []);
	assert.deepEqual(proficient("type=martial weapon|property=glowing;light"), ["martial light"]);
});

test("a filter that names no known category and no property gives no weapon", () => {
	assert.deepEqual(proficient("type=exotic weapon"), []);
	assert.deepEqual(proficient("type=exotic weapon|property=light"), []);
	assert.deepEqual(proficient("rarity=none"), []);
	assert.deepEqual(proficient("no filter at all"), []);
});

test("a filter with a wrong type or an inherited name does not stop evaluate", () => {
	const inherited = JSON.parse('{"toString": 1, "valueOf": 1}');
	for (const bad of [5, true, ["x"], {}, inherited, "constructor=x|toString=y|__proto__=z", "type=;|property=;", "=|=;|;"]) assert.deepEqual(proficient(bad), [], JSON.stringify(bad));
	assert.doesNotThrow(() => withWeapons([{choose: {fromFilter: inherited, count: 1}}]));
});

test("a choice from a filter offers the weapons of each category, and all weapons without a category", () => {
	const offered = fromFilter => withWeapons([{choose: {fromFilter, count: 1}}]).choices.find(c => c.id.includes(":weapon:")).options.map(o => o.value).filter(n => WEAPONS.includes(n));
	assert.deepEqual(offered("type=simple weapon"), ["simple light", "simple plain"]);
	assert.deepEqual(offered("type=simple weapon;martial weapon"), [...WEAPONS].sort());
	assert.deepEqual(offered("miscellaneous=mundane"), [...WEAPONS].sort());
});
