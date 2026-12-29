// Own items with rules: what the form gives, what the server accepts, and what counts on the sheet.
import {test} from "node:test";
import assert from "node:assert/strict";
import {draftOfKind, rulesDraft, rulesOfDraft} from "../../shared/engine/item-form.js";
import {isMagic, parseItemRules, readItemRules} from "../../shared/engine/item-rules.js";
import {actionChoices, actionItems} from "../../shared/engine/actions.js";
import {resolveItem, templateRules} from "../../shared/engine/items.js";
import {editEntry, ownEntry} from "../../shared/engine/own-items.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter, newState, validateCharacter} from "../../shared/character.js";
import {creditItem, parseEntry, parseNewItem, takeFromCharacter} from "../../shared/treasury.js";
import {magicForms} from "../../shared/engine/loot-generator.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {importFoundryActor} from "../../shared/foundry/import.js";
import {fixtureIndex} from "../helpers/helpers.mjs";

const {idx} = await fixtureIndex();

/** The values that the template Longsword gives. */
const SWORD = {kind: "melee", category: "martial", damage: "1d8", damageType: "slashing", twoHands: "1d10"};
const BLADE = {...SWORD, base: "longsword|tst", weapon: 1, extra: [{dice: "1d6", type: "fire"}], attune: true, charges: 3, recharge: "dawn", regain: "1d3"};
const RING = {kind: "ring", ac: 1, save: 2, spellAttack: 1, spellDc: 1, abilities: {con: {set: 19}, str: {add: 2}}, resist: ["cold"]};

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
		{kind: "sword"}, {kind: "__proto__"}, {kind: 1}, {...SWORD, damage: "lots"}, {...SWORD, damageType: "love"}, {...SWORD, twoHands: "x"}, {...SWORD, properties: ["constructor"]}, {...SWORD, properties: "F"}, {...SWORD, range: "far"}, {...SWORD, ammunition: "<b>"},
		{kind: "armor"}, {kind: "armor", weight: "toString", armorClass: 12}, {kind: "armor", weight: "light", armorClass: 31}, {kind: "armor", weight: "heavy", armorClass: 16, strength: 1.5}, {kind: "shield"}, {kind: "potion", heal: "all"},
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
	// The template is gone: a warning, and the weapon stays as the form says it.
	const lost = evaluate(fighter(own({...BLADE, base: "gone|tst", ac: 1})), idx);
	assert.equal(lost.sheet.attacks.find(a => a.id === "e1").damage, blade.damage);
	assert.ok(lost.warnings.some(w => JSON.stringify(w).includes("gone|tst")));
});

test("an own item changes the values of the character only while it is equipped", () => {
	const [bare, off, on] = [fighter(), fighter(own(RING, {equipped: false})), fighter(own(RING))].map(sheetOf);
	assert.deepEqual([off.ac.value, off.scores, off.defenses], [bare.ac.value, bare.scores, bare.defenses]);
	assert.equal(on.ac.value, bare.ac.value + 1);
	assert.deepEqual([on.scores.str, on.scores.con, on.scores.dex], [bare.scores.str + 2, 19, bare.scores.dex]);
	assert.equal(on.saves.wis.total, bare.saves.wis.total + 2);
	assert.ok(JSON.stringify(on).includes("cold"));
	const armor = own({...templateRules(idx, "chain mail|tst"), ac: 2});
	assert.equal(sheetOf(fighter(armor)).ac.value, sheetOf(fighter({id: "e1", ref: "chain mail|tst", qty: 1, equipped: true})).ac.value + 2);
});

test("the form gives the rules back, and names the fields that are not right", () => {
	const armor = {kind: "armor", weight: "heavy", armorClass: 16, stealth: true, strength: 13};
	const bow = {kind: "ranged", category: "martial", damage: "1d8", damageType: "piercing", properties: ["H", "2H"], range: "150/600", ammunition: "arrow"};
	for (const rules of [BLADE, parseItemRules(RING, refuse), null, armor, bow, {kind: "shield", armorClass: 2}, {kind: "potion", heal: "2d4+2"}, {kind: "scroll"}, {kind: "other", base: "rope|tst"}]) assert.deepEqual(rulesOfDraft(rulesDraft(rules)).rules, rules);
	const draft = {...rulesDraft(BLADE), weapon: "+2"};
	assert.equal(rulesOfDraft(draft).rules.weapon, 2);
	// Another kind takes the template and the damage away. The other magic stays.
	assert.deepEqual(rulesOfDraft(draftOfKind(draft, "other")).rules, {attune: true, charges: 3, recharge: "dawn", regain: "1d3"});
	const wrong = {...draft, ac: "two", save: "20", extra: [{dice: "fire", type: "fire"}], abilities: [{ability: "str", mode: "add", value: ""}], charges: "x", regain: "?"};
	assert.deepEqual([...rulesOfDraft(wrong).bad].sort(), ["ability.0", "ac", "charges", "extra.0", "save"]);
	assert.deepEqual([...rulesOfDraft({...draft, regain: "?"}).bad], ["regain"]);
	const bad = (kind, fields) => [...rulesOfDraft({...draftOfKind(rulesDraft(null), kind), ...fields}).bad];
	assert.deepEqual([bad("melee", {damage: "x", twoHands: "y", range: "far"}), bad("armor", {armorClass: "", strength: "x"}), bad("potion", {heal: "all"})], [["damage", "twoHands", "range"], ["armorClass", "strength"], ["heal"]]);
	assert.deepEqual(bad("melee", {damage: " ", range: " "}), []);
	for (const kind of ["melee", "ranged", "armor", "shield", "ring", "potion", "ammunition"]) assert.deepEqual(bad(kind, {}), [], kind);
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
	assert.deepEqual([ring.type, ring.system.type.value], ["equipment", "ring"]);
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
	for (const name of ["Dagger", "Mace", "Shortsword"]) assert.equal(row(priest(named(name, {...SWORD, base: "longsword|tst"}))).proficient, plain.proficient, name);
	const bow = named("Test Arrow Storm", {...templateRules(idx, "longbow|tst"), charges: 3});
	const arrows = {id: "a", custom: {name: "Test Arrows", description: "", weight: 0}, qty: 20};
	assert.deepEqual([row(fighter(bow, arrows)).ammo.id, row(fighter(bow, arrows)).ammo.options.length], ["a", 1]);
});

test("a template fills the form, and the form has the last word", () => {
	assert.deepEqual(templateRules(idx, "longsword|tst"), {...SWORD, base: "longsword|tst"});
	assert.equal(templateRules(idx, "gone|tst"), null);
	// Every item of the data gives rules that the server accepts.
	for (const [key, item] of [...idx.items, ...idx.baseitems]) {
		const rules = templateRules(idx, key);
		assert.deepEqual(parseItemRules(rules, refuse), rules, key);
		assert.ok(resolveItem(idx, own(rules)), item.name);
	}
	// What the form says replaces the values of the template, also when a field is empty.
	const item = rules => resolveItem(idx, own(rules));
	const light = item({kind: "melee", category: "simple", base: "longsword|tst", damage: "1d4", damageType: "fire", properties: ["F", "T"], range: "20/60"});
	assert.deepEqual([light.weaponCategory, light.dmg1, light.dmg2, light.dmgType, light.property, light.range, light._baseKey], ["simple", "1d4", undefined, "F", ["F", "T"], "20/60", "longsword|tst"]);
	assert.deepEqual([item({kind: "other", base: "longsword|tst"}).dmg1, isMagic({...SWORD, base: "longsword|tst"}), isMagic({kind: "ring"}), isMagic({...SWORD, weapon: 1}), isMagic(null)], ["1d8", false, true, true, false]);
	// Rules from before the kinds have only the template.
	assert.equal(sheetOf(fighter(own({base: "longsword|tst", weapon: 1}))).attacks.find(a => a.id === "e1").damage, "1d8+4");
});

test("an own weapon, an own armor and an own potion need no template", () => {
	const attack = (char, id = "e1") => sheetOf(char).attacks.find(a => a.id === id);
	const spear = attack(fighter(own({kind: "melee", category: "martial", damage: "2d4", damageType: "cold", properties: ["R"], twoHands: "2d6"})));
	assert.deepEqual([spear.proficient, spear.damage, spear.versatile, spear.damageType, spear.reach, spear.mastery], [true, "2d4+3", "2d6+3", "C", 10, []]);
	const bow = attack(fighter(own({kind: "ranged", category: "simple", damage: "1d6", damageType: "piercing", range: "80/320", ammunition: "arrow"}), {id: "a", custom: {name: "Test Arrows", description: "", weight: 0}, qty: 20}));
	assert.deepEqual([bow.ability, bow.range, bow.ammo.id], ["dex", "80/320", "a"]);
	const ac = rules => sheetOf(fighter(own(rules))).ac.value;
	assert.deepEqual([ac({kind: "armor", weight: "light", armorClass: 12}), ac({kind: "armor", weight: "heavy", armorClass: 17}), ac({kind: "shield", armorClass: 3})], [13, 17, 14]);
	const potion = sheetOf(fighter(own({kind: "potion", heal: "2d4+2"}, {equipped: false})));
	assert.equal(potion.inventory[0].healing, "2d4+2");
	assert.deepEqual(potion.actions.rows.map(r => [r.type, r.name]).filter(([, name]) => name === "Emberfang"), [["bonus", "Emberfang"]]);
	// The free name gives no proficiency.
	const wizard = item => validateCharacter({...fighter(item), levels: [{class: "priest|tst", hp: null}]});
	assert.equal(attack(wizard(own({kind: "melee", category: "martial", damage: "1d8", damageType: "slashing"}, {custom: {name: "Mace", description: "", weight: 1, rules: {kind: "melee", category: "martial", damage: "1d8", damageType: "slashing"}}}))).proficient, false);
});

test("Foundry gets a plain own weapon without the mark for magic, and each part of the extra damage with its type", () => {
	const system = rules => {
		const char = fighter(own(rules));
		return exportFoundryActor(char, evaluate(char, idx), idx).items.find(i => i.name === "Emberfang").system;
	};
	assert.equal(system({...SWORD, base: "longsword|tst"}).properties.includes("mgc"), false);
	assert.equal(system(BLADE).properties.includes("mgc"), true);
	assert.equal(system({...SWORD, base: "longsword|tst", extra: [{dice: "1d6+1", type: "fire"}]}).damage.base.bonus, "1d6[fire] + 1[fire]");
});

test("an own item with charges and without a text is in the dialog for the actions", () => {
	const {sheet} = evaluate(fighter(own({charges: 3}, {custom: {name: "Wand", description: "", weight: 1, rules: {charges: 3}}})), idx);
	const lines = actionChoices(sheet, actionItems(sheet.inventory), undefined);
	assert.ok(lines.some(l => l.name === "Wand" && l.part === "others"));
});
