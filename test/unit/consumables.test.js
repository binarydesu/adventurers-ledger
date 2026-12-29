// Potions, ammunition, favorites, the spell filters and what a new level changes.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {chooseAmmo, drinkPotion, healingDice, shoot} from "../../shared/engine/consumables.js";
import {MAX_FAVORITES, favoritesOf, isFull, toggleFavorite} from "../../shared/engine/favorites.js";
import {levelChanges, levelSwaps, swapped} from "../../shared/engine/level-changes.js";
import {passesChips} from "../../shared/engine/spell-list.js";
import {newCharacter, newState, validateCharacter} from "../../shared/character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const archer = (inventory, extra = {}) => ({...newCharacter({ruleset: "2024", name: "Archer"}), levels: [{class: "fighter|tst", hp: null}], inventory, ...extra});
const bow = {id: "bow", ref: "longbow|tst", qty: 1, equipped: true};
const ammoOf = char => evaluate(char, idx).sheet.attacks.find(a => a.id === "bow").ammo;

test("a healing potion has its dice, and a drink heals and takes one", () => {
	assert.equal(healingDice(idx.items.get("potion of test healing|tst")), "2d4+2");
	assert.equal(healingDice(idx.items.get("test pack|tst")), null);
	assert.equal(healingDice({type: "P", entries: ["You regain {@dice many} hit points."]}), null);
	const char = archer([{id: "p", ref: "potion of test healing|tst", qty: 2}], {state: {...newState(), hp: {current: 0, temp: 0}, deathSaves: {success: 1, fail: 2}}});
	const once = drinkPotion(char, "p", 7, 12);
	assert.deepEqual([once.state.hp.current, once.inventory[0].qty, once.state.deathSaves], [7, 1, {success: 0, fail: 0}]);
	const twice = drinkPotion(once, "p", 7, 12);
	assert.deepEqual([twice.state.hp.current, twice.inventory.length], [12, 0], "at most the maximum, and the last potion goes");
	assert.equal(drinkPotion(twice, "p", 7, 12), null);
	const formed = drinkPotion({...char, state: {...char.state, wildShape: {pool: true, hp: 3, hpMax: 8}}}, "p", 7, 12);
	assert.deepEqual([formed.state.wildShape.hp, formed.state.hp.current], [8, 0], "a form heals first");
});

test("a bow counts its ammunition", () => {
	const items = [bow, {id: "bundle", ref: "test arrows (20)|tst", qty: 1}, {id: "none", ref: "test arrow|tst", qty: 0}, {id: "some", ref: "test arrow|tst", qty: 2}, {id: "own", custom: {name: "Silver test arrow"}, qty: 5}, {id: "dagger", ref: "dagger|tst", qty: 1}];
	const char = archer(items);
	assert.deepEqual(ammoOf(char).options.map(o => o.id), ["none", "some", "own"], "a bundle is no ammunition until it is unpacked");
	assert.deepEqual([ammoOf(char).id, ammoOf(char).qty], ["some", 2]);
	const shot = shoot(shoot(shoot(char, "some"), "some"), "some");
	assert.equal(shot.inventory.find(e => e.id === "some").qty, 0, "never below 0");
	const own = validateCharacter(chooseAmmo(char, "bow", "own"));
	assert.equal(ammoOf(own).id, "own");
	assert.deepEqual([ammoOf(chooseAmmo(char, "bow", "off")).id, ammoOf(chooseAmmo(char, "bow", "off")).off], [null, true]);
	assert.deepEqual([ammoOf(archer([bow])).id, ammoOf(archer([bow])).options], [null, []]);
	assert.equal(evaluate(archer([{id: "d", ref: "dagger|tst", qty: 1, equipped: true}]), idx).sheet.attacks[0].ammo, null);
	assert.equal(validateCharacter(archer([{...bow, ammo: "<b>"}])).inventory[0].ammo, undefined);
});

test("favorite forms and companions stay with the character", () => {
	const list = ["form:mock wolf|tst", "companion:mock raven|tst"];
	const char = validateCharacter({...newCharacter({name: "Dru"}), favorites: [...list, "bad", 5, "other:x"]});
	assert.deepEqual(char.favorites, list);
	assert.deepEqual(favoritesOf(char.favorites, "form"), ["mock wolf|tst"]);
	assert.deepEqual(favoritesOf(char.favorites, "companion"), ["mock raven|tst"]);
	assert.deepEqual(favoritesOf(undefined, "form"), []);
	assert.deepEqual(toggleFavorite(char, list[0]).favorites, [list[1]]);
	assert.equal(validateCharacter(newCharacter({name: "Dru"})).favorites, undefined);
});

test("the favorites of the old box stay stored, but they take no place away from a form", () => {
	const old = Array.from({length: MAX_FAVORITES - 1}, (_, i) => `item:${i}`);
	const one = toggleFavorite(validateCharacter({...newCharacter({name: "Dru"}), favorites: old}), "form:a|tst");
	assert.deepEqual(one.favorites, [...old, "form:a|tst"]);
	assert.equal(isFull(one.favorites), false);
	const two = validateCharacter(toggleFavorite(one, "form:b|tst"));
	assert.deepEqual(two.favorites, ["form:a|tst", "form:b|tst"]);
	assert.equal(isFull(Array.from({length: MAX_FAVORITES}, (_, i) => `form:${i}`)), true);
});

test("the row of a healing potion in the box \"Actions\" knows its item", () => {
	const rows = inventory => evaluate(archer(inventory), idx).sheet.actions.rows.filter(r => r.origin?.type === "item").map(r => [r.name, r.itemId]);
	const potion = (id, qty = 1) => ({id, ref: "potion of test healing|tst", qty});
	assert.deepEqual(rows([potion("p"), potion("q")]), [["Potion of Test Healing", "p"]]);
	assert.deepEqual(rows([potion("p", 0), potion("q")]), [["Potion of Test Healing", "q"]], "an empty one gives its place to the next");
});

test("spell filters: one time is enough, concentration and ritual must both fit", () => {
	const spell = (unit, extra = {}) => ({time: [{number: 1, unit}], ...extra});
	const on = (...x) => new Set(x);
	assert.ok(passesChips(spell("bonus"), on()));
	assert.ok(passesChips(spell("bonus"), on("bonus", "reaction")));
	assert.ok(!passesChips(spell("action"), on("bonus", "reaction")));
	assert.ok(!passesChips(spell("bonus"), on("bonus", "concentration")));
	assert.ok(passesChips(spell("bonus", {duration: [{concentration: true}]}), on("bonus", "concentration")));
	assert.ok(!passesChips(spell("action", {duration: [{concentration: true}]}), on("concentration", "ritual")));
	assert.ok(passesChips(spell("minute", {meta: {ritual: true}}), on("ritual")));
});

test("a new level lists the values that change", () => {
	const wizard = n => evaluate({...newCharacter({ruleset: "2024"}), levels: Array.from({length: n}, () => ({class: "wizard|tst", hp: null}))}, idx);
	const [one, two] = [wizard(1), wizard(2)];
	const changes = levelChanges(one, two);
	assert.deepEqual(changes.find(c => c.kind === "hp"), {kind: "hp", from: one.sheet.hp.max, to: two.sheet.hp.max});
	assert.deepEqual(changes.filter(c => c.kind === "slots").map(c => [c.level, c.from, c.to]), one.sheet.spellcasting.slots.map((n, i) => [i + 1, n, two.sheet.spellcasting.slots[i]]).filter(([, a, b]) => a !== b));
	assert.deepEqual(levelChanges(two, two), []);
	assert.deepEqual(levelSwaps(one, two, "wizard|tst"), [], "a class without a rule");
});

test("a rule offers one replacement, only for what the character had before", () => {
	const pool = (value, limit = 3) => ({id: "spells:bard|x:prepared", labelKey: "l", value, limit, options: ["a", "b", "c", "d"].map(v => ({value: v, label: v.toUpperCase()}))});
	const result = (pools, choices = []) => ({ruleset: "2024", pools, choices});
	const [swap, ...rest] = levelSwaps(result([pool(["a", "b"])]), result([pool(["a", "b"], 4)]), "bard|x");
	assert.equal(rest.length, 0);
	assert.deepEqual([swap.value.map(o => o.value), swap.options.map(o => o.value)], [["a", "b"], ["c", "d"]]);
	assert.deepEqual(swapped(result([pool(["a", "b"])]), swap, "a", "d"), ["d", "b"]);
	const [again] = levelSwaps(result([pool(["a", "a*2"])]), result([pool(["a", "a*2"], 4)]), "bard|x");
	assert.deepEqual(again.value.map(v => v.value), ["a*2"], "of an option that stands there twice, the last pick can go");
	assert.deepEqual(swapped(result([pool(["a", "b"])]), swap, "a", "a*2"), ["a", "b"], "one more pick of the same option is no swap");
	assert.deepEqual(levelSwaps(result([]), result([pool(["a"])]), "bard|x"), []);
	assert.deepEqual(levelSwaps({...result([pool(["a"])]), ruleset: "2014"}, {...result([pool(["a"])]), ruleset: "2014"}, "bard|x"), []);
	const style = value => ({id: "L1:fp", kind: "feat", type: "entity", value, origin: {classKey: "fighter|x", feature: "Fighting Style"}, options: ["x", "y"].map(v => ({value: v, label: v}))});
	const [feat] = levelSwaps(result([], [style("x")]), result([], [style("x")]), "fighter|x");
	assert.deepEqual([feat.choice, swapped(null, feat, "x", "y")], [true, "y"]);
});
