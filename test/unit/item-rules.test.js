// Own items with rules: what the form gives, what the server accepts, and what counts on the sheet.
import {test} from "node:test";
import assert from "node:assert/strict";
import {parseItemRules, readItemRules, rulesDraft, rulesOfDraft} from "../../shared/engine/item-rules.js";
import {actionChoices, actionItems} from "../../shared/engine/actions.js";
import {isWeaponBase, resolveItem} from "../../shared/engine/items.js";
import {editEntry, ownEntry} from "../../shared/engine/own-items.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter, newState, validateCharacter} from "../../shared/character.js";
import {creditItem, parseEntry, parseNewItem, takeFromCharacter} from "../../shared/treasury.js";
import {magicForms} from "../../shared/engine/loot-generator.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {importFoundryActor} from "../../shared/foundry/import.js";
import {fixtureIndex} from "../helpers/helpers.mjs";

const {idx} = await fixtureIndex();

const BLADE = {base: "longsword|tst", weapon: 1, extra: [{dice: "1d6", type: "fire"}], attune: true, charges: 3, recharge: "dawn", regain: "1d3"};
const RING = {ac: 1, save: 2, spellAttack: 1, spellDc: 1, abilities: {con: {set: 19}, str: {add: 2}}, resist: ["cold"]};

const own = (rules, more = {}) => ({...ownEntry({name: "Emberfang", text: "It glows.", weight: 3, rules}, "e1"), equipped: true, attuned: true, ...more});
const fighter = (...inventory) => validateCharacter({
	...newCharacter({ruleset: "2024", name: "Own"}), abilities: {method: "manual", base: {str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10}},
	levels: [{class: "fighter|tst", hp: null}], state: newState(), inventory,
});
const sheetOf = char => evaluate(char, idx).sheet;
const refuse = message => {
	throw new Error(message);
};

test("only known fields with their limits get through", () => {
	assert.deepEqual(parseItemRules({...BLADE, more: 1, extra: [{dice: " 1D6 ", type: "fire", x: 1}]}, refuse), BLADE);
	assert.deepEqual(parseItemRules(RING, refuse), {...RING, abilities: {str: {add: 2}, con: {set: 19}}});
	for (const nothing of [null, undefined, {}, {weapon: 0, extra: [], resist: [], abilities: {}, attune: false, charges: 0, recharge: "dawn"}]) assert.equal(parseItemRules(nothing, refuse), null);
	for (const bad of [
		"x", [], {base: "a<b"}, {base: 1}, {base: "x".repeat(201)}, {weapon: 11}, {ac: 1.5}, {save: "1"}, {extra: "1d6"}, {extra: [null]}, {extra: [{dice: "1d6", type: "love"}]}, {extra: [{dice: "x", type: "fire"}]},
		{extra: Array(4).fill({dice: "1d6", type: "fire"})}, {abilities: []}, {abilities: {str: 2}}, {abilities: {str: {set: 31}}}, {abilities: {str: {add: 0}}}, {resist: "fire"}, {resist: ["constructor"]}, {charges: 100}, {charges: 1, recharge: "never"}, {charges: 1, regain: "many"},
	]) {
		assert.throws(() => parseItemRules(bad, refuse), Error, JSON.stringify(bad));
		assert.equal(readItemRules(bad), null);
	}
	assert.throws(() => fighter(own({ac: 99})), /inventory\[0\]\.custom\.rules/);
	assert.deepEqual(fighter(own(BLADE)).inventory[0].custom.rules, BLADE);
	assert.equal("rules" in fighter(own(null)).inventory[0].custom, false);
});

test("an own weapon has the values of its base item, its bonus, its extra damage and its charges", () => {
	const row = char => sheetOf(char).attacks.find(a => a.id === "e1");
	const plain = row(fighter({id: "e1", ref: "longsword|tst", qty: 1, equipped: true}));
	const blade = row(fighter(own(BLADE)));
	assert.deepEqual([blade.name, blade.proficient, blade.toHit, blade.damageType, blade.properties, blade.extra], ["Emberfang", true, plain.toHit + 1, plain.damageType, plain.properties, BLADE.extra]);
	assert.equal(blade.damage, plain.damage.replace(/\d+$/, n => Number(n) + 1));
	// Without attunement it is still a weapon, but nothing of the magic counts.
	const cold = fighter(own(BLADE, {attuned: false}));
	assert.deepEqual([row(cold).toHit, row(cold).damage, "extra" in row(cold)], [plain.toHit, plain.damage, false]);
	const charges = char => sheetOf(char).resources.find(r => r.id === "item:e1");
	assert.equal(charges(cold), undefined);
	assert.deepEqual([charges(fighter(own(BLADE))).max, charges(fighter(own(BLADE))).recharge], [3, "day"]);
	assert.deepEqual([resolveItem(idx, own(BLADE)).weight, resolveItem(idx, own(BLADE)).value], [3, undefined]);
	// The base item is gone: no weapon, a warning, and the other bonuses stay.
	const lost = evaluate(fighter(own({...BLADE, base: "gone|tst", ac: 1})), idx);
	assert.equal(lost.sheet.attacks.some(a => a.id === "e1"), false);
	assert.ok(lost.warnings.some(w => JSON.stringify(w).includes("gone|tst")));
});

test("an own item changes the values of the character only while it is equipped", () => {
	const [bare, off, on] = [fighter(), fighter(own(RING, {equipped: false})), fighter(own(RING))].map(sheetOf);
	assert.deepEqual([off.ac.value, off.scores, off.defenses], [bare.ac.value, bare.scores, bare.defenses]);
	assert.equal(on.ac.value, bare.ac.value + 1);
	assert.deepEqual([on.scores.str, on.scores.con, on.scores.dex], [bare.scores.str + 2, 19, bare.scores.dex]);
	assert.equal(on.saves.wis.total, bare.saves.wis.total + 2);
	assert.ok(JSON.stringify(on).includes("cold"));
	const armor = own({base: "chain mail|tst", ac: 2});
	assert.equal(sheetOf(fighter(armor)).ac.value, sheetOf(fighter({id: "e1", ref: "chain mail|tst", qty: 1, equipped: true})).ac.value + 2);
});

test("the form gives the rules back, and names the fields that are not right", () => {
	for (const [rules, weapon] of [[BLADE, true], [parseItemRules(RING, refuse), false], [null, false]]) assert.deepEqual(rulesOfDraft(rulesDraft(rules), weapon).rules, rules);
	const draft = {...rulesDraft(BLADE), weapon: "+2"};
	assert.equal(rulesOfDraft(draft, true).rules.weapon, 2);
	// Without a weapon as the base, its damage does not count.
	assert.deepEqual(rulesOfDraft({...draft, base: ""}, false).rules, {attune: true, charges: 3, recharge: "dawn", regain: "1d3"});
	const wrong = {...draft, ac: "two", save: "20", extra: [{dice: "fire", type: "fire"}], abilities: [{ability: "str", mode: "add", value: ""}], charges: "x", regain: "?"};
	assert.deepEqual([...rulesOfDraft(wrong, true).bad].sort(), ["ability.0", "ac", "charges", "extra.0", "save"]);
	assert.deepEqual([...rulesOfDraft({...draft, regain: "?"}, true).bad], ["regain"]);
});

test("the rules go into the treasury and to the next character, with the spent charges", () => {
	const item = parseNewItem({name: "Emberfang", note: "It glows.", weight: 3, rules: BLADE}, "t1");
	assert.deepEqual(item, {id: "t1", name: "Emberfang", qty: 1, note: "It glows.", key: null, weight: 3, rules: BLADE});
	assert.equal("rules" in parseNewItem({name: "Longsword", key: "longsword|tst", rules: BLADE}, "t1"), false);
	assert.throws(() => parseNewItem({name: "Bad", rules: {ac: 99}}, "t1"), /bonus/);
	const char = validateCharacter(creditItem(fighter(), item, 1, "e1"));
	assert.deepEqual(char.inventory[0].custom, {name: "Emberfang", description: "It glows.", weight: 3, rules: BLADE});
	const used = {...char, state: {...char.state, resourcesUsed: {"item:e1": 2}}};
	const {entry} = takeFromCharacter(used, {entryId: "e1", qty: 1}, {makeId: () => "t2", nameOf: e => e.custom.name});
	assert.deepEqual(entry, {...item, id: "t2", used: 2});
	assert.deepEqual(parseEntry(entry, () => "t2"), entry);
	assert.equal(editEntry(char.inventory[0], {name: "New", text: "", weight: 1, rules: null}).custom.rules, undefined);
	assert.deepEqual(editEntry(char.inventory[0], {name: "New", text: "", weight: 1}).custom.rules, BLADE);
});

test("Foundry gets the weapon with its damage, and an import brings the rules back", () => {
	const char = fighter(own(BLADE), {...own(RING), id: "e2"});
	const actor = exportFoundryActor(char, evaluate(char, idx), idx);
	const [blade, ring] = actor.items.filter(i => i.name === "Emberfang");
	assert.deepEqual([blade.type, blade.system.magicalBonus, blade.system.damage.base.bonus, blade.system.uses.max], ["weapon", 1, "1d6[fire]", "3"]);
	assert.match(blade.system.description.value, /It glows/);
	assert.equal(ring.type, "equipment");
	const back = importFoundryActor(actor, idx).char;
	assert.deepEqual(back.inventory.map(e => e.custom.rules), char.inventory.map(e => e.custom.rules));
});

test("the search of the DM has the magic forms of the common items", () => {
	const forms = magicForms(idx, "2024");
	assert.ok(forms.some(f => f.name === "+1 Longsword" && f.base === "longsword|tst"));
	assert.ok(forms.every(f => resolveItem(idx, f)?.name === f.name));
	assert.equal(magicForms(idx, "2024"), forms);
});

test("the free name of an own item gives no proficiency and no ammunition", () => {
	const named = (name, rules, extra) => own(rules, {...extra, custom: {name, description: "", weight: 1, rules}});
	// The priest has no training with martial weapons.
	const priest = item => validateCharacter({...fighter(item), levels: [{class: "priest|tst", hp: null}]});
	const row = char => sheetOf(char).attacks.find(a => a.id === "e1");
	const plain = row(priest({id: "e1", ref: "longsword|tst", qty: 1, equipped: true}));
	for (const name of ["Dagger", "Mace", "Shortsword"]) assert.equal(row(priest(named(name, {base: "longsword|tst"}))).proficient, plain.proficient, name);
	const bow = named("Test Arrow Storm", {base: "longbow|tst", charges: 3});
	const arrows = {id: "a", custom: {name: "Test Arrows", description: "", weight: 0}, qty: 20};
	assert.deepEqual([row(fighter(bow, arrows)).ammo.id, row(fighter(bow, arrows)).ammo.options.length], ["a", 1]);
});

test("a base item that is gone keeps the rules of a weapon in the form", () => {
	const rules = {base: "gone|tst", weapon: 1, extra: [{dice: "1d6", type: "fire"}], ac: 1};
	assert.deepEqual(rulesOfDraft(rulesDraft(rules), isWeaponBase(idx, rules.base)).rules, rules);
	assert.deepEqual([isWeaponBase(idx, ""), isWeaponBase(idx, "shield|tst"), isWeaponBase(idx, "longsword|tst")], [false, false, true]);
});

test("Foundry gets a plain own weapon without the mark for magic, and each part of the extra damage with its type", () => {
	const system = rules => {
		const char = fighter(own(rules));
		return exportFoundryActor(char, evaluate(char, idx), idx).items.find(i => i.name === "Emberfang").system;
	};
	assert.equal(system({base: "longsword|tst"}).properties.includes("mgc"), false);
	assert.equal(system(BLADE).properties.includes("mgc"), true);
	assert.equal(system({base: "longsword|tst", extra: [{dice: "1d6+1", type: "fire"}]}).damage.base.bonus, "1d6[fire] + 1[fire]");
});

test("an own item with charges and without a text is in the dialog for the actions", () => {
	const {sheet} = evaluate(fighter(own({charges: 3}, {custom: {name: "Wand", description: "", weight: 1, rules: {charges: 3}}})), idx);
	const lines = actionChoices(sheet, actionItems(sheet.inventory), undefined);
	assert.ok(lines.some(l => l.name === "Wand" && l.part === "others"));
});
