// The uses in the Foundry VTT export and import, against a real 5etools copy.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {importFoundryActor} from "../../shared/foundry/import.js";
import {entryCharges} from "../../shared/foundry/uses.js";
import {resolveItem} from "../../shared/engine/items.js";
import {parseDice} from "../../shared/dice.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let idx;

test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

/** The file of a character, as Foundry gets it. */
const file = char => JSON.parse(JSON.stringify(exportFoundryActor(char, evaluate(char, idx), idx)));

test("free uses by the proficiency bonus or an ability: the sheet and the file have the same number", opts, () => {
	const names = new Set();
	const uses = v => Object.entries(v && typeof v === "object" ? v : {}).forEach(([k, x]) => {
		if (["daily", "rest", "resource"].includes(k) && !Array.isArray(x)) Object.keys(x).forEach(n => names.add(n.replace(/e$/, "")));
		else uses(x);
	});
	for (const map of [idx.races, idx.subclasses, idx.classes, idx.feats, idx.optionalfeatures, idx.backgrounds]) for (const e of map.values()) uses(e.additionalSpells);
	assert.deepEqual([...names].filter(n => !/^\d+$/.test(n)).sort(), ["cha", "int", "pb"], "a new name needs a rule in useCount");

	const c = newCharacter({ruleset: "2024", name: "Pat"});
	const make = (cls, level, more) => validateCharacter({...c, abilities: {method: "manual", base: {str: 10, dex: 10, con: 10, int: 18, wis: 10, cha: 18}}, levels: Array.from({length: level}, () => ({class: cls, hp: null})), ...more});
	const gnome = [...idx.races].find(([, r]) => /Forest Gnome/.test(r.name) && r.source === "XPHB")?.[0];
	for (const [char, spell, max] of [
		[make("fighter|xphb", 9, {species: {key: gnome}}), "speak with animals|xphb", 4],
		[make("warlock|xphb", 3, {subclasses: {"warlock|xphb": "warlock|xphb|archfey|xphb"}}), "misty step|xphb", 4],
		[make("artificer|efa", 9, {subclasses: {"artificer|efa": "artificer|efa|alchemist|efa"}}), "lesser restoration|xphb", 4],
	]) {
		const counter = evaluate(char, idx).sheet.resources.find(r => r.origin?.spell === spell);
		assert.equal(counter?.max, max, spell);
		const name = idx.spells.get(spell).name;
		const items = file(char).items.filter(i => i.system.uses && (i.name === name || i.name === counter.origin.name));
		assert.deepEqual(items.map(i => i.system.uses.max), items.map(() => String(max)), spell);
	}
});

test("the points of a monk and of a sorcerer are at their feature, and come back", opts, () => {
	for (const [cls, ruleset, column, feature] of [
		["monk|phb", "2014", "ki-points", "Ki"], ["monk|xphb", "2024", "focus-points", "Monk's Focus"],
		["sorcerer|phb", "2014", "sorcery-points", "Font of Magic"], ["sorcerer|xphb", "2024", "sorcery-points", "Font of Magic"],
	]) {
		const c = newCharacter({ruleset, name: "Pat"});
		const id = `res:${cls}:${column}`;
		const at = level => validateCharacter({...c, levels: Array.from({length: level}, () => ({class: cls, hp: null})), state: {...c.state, resourcesUsed: level > 1 ? {[id]: 2} : {}}});
		const actor = file(at(5));
		const {max, spent} = actor.items.find(i => i.name === feature).system.uses;
		assert.deepEqual([max, spent], ["5", 2], cls);
		assert.deepEqual(importFoundryActor(actor, idx).char.state.resourcesUsed, {[id]: 2}, cls);
		assert.equal(file(at(1)).items.some(i => i.name === feature), false, cls);
	}
});

test("the counters of the first features of a subclass have an item, and come back", opts, () => {
	for (const [cls, ruleset, sub, counter] of [
		["paladin|phb", "2014", "Devotion", "Channel Divinity"], ["wizard|phb", "2014", "Bladesinging", "Bladesong"],
		["fighter|phb", "2014", "Battle Master", "Superiority Dice"], ["fighter|xphb", "2024", "Psi Warrior", "Telekinetic Movement"],
	]) {
		const c = newCharacter({ruleset, name: "Pat"});
		const key = [...idx.subclasses].find(([k, s]) => k.startsWith(`${cls}|`) && s.shortName === sub)[0];
		const plain = {...c, levels: Array.from({length: 5}, () => ({class: cls, hp: null})), subclasses: {[cls]: key}};
		const all = evaluate(plain, idx).sheet.resources.filter(r => !r.unlimited);
		assert.ok(all.some(r => r.name === counter), `${sub}: ${all.map(r => r.name)}`);
		const used = Object.fromEntries(all.map(r => [r.id, 1]));
		const actor = file(validateCharacter({...plain, state: {...c.state, resourcesUsed: used}}));
		assert.equal(actor.items.filter(i => i.system.uses).length, all.length, sub);
		assert.deepEqual(importFoundryActor(actor, idx).char.state.resourcesUsed, used, sub);
	}
});

test("every item with charges has them in the file, in a type that has uses in Foundry, and they come back", opts, () => {
	const keys = [...idx.items.keys()].filter(key => entryCharges({id: "a", qty: 1}, resolveItem(idx, {ref: key})));
	assert.ok(keys.length > 100, `${keys.length} items with charges`);
	const c = newCharacter({ruleset: "2024", name: "Cara"});
	for (let at = 0; at < keys.length; at += 100) {
		const part = keys.slice(at, at + 100);
		const inventory = part.map((ref, i) => ({id: `i${i}`, ref, qty: 1, equipped: false, attuned: i % 2 === 0, notes: null}));
		const actor = file(validateCharacter({...c, inventory, state: {...c.state, resourcesUsed: Object.fromEntries(part.map((_, i) => [`item:i${i}`, 1]))}}));
		// The unarmed strike is a weapon in the file, but nobody carries it.
		for (const item of actor.items.filter(i => i.system.type?.value !== "natural")) {
			assert.ok(["weapon", "equipment", "tool", "consumable"].includes(item.type), `${item.name}: ${item.type}`);
			assert.equal(item.system.uses.spent, 1, item.name);
			for (const {type, formula} of item.system.uses.recovery) if (type === "formula") parseDice(formula);
		}
		const {char} = importFoundryActor(actor, idx);
		assert.deepEqual(char.inventory.map(e => char.state.resourcesUsed[`item:${e.id}`]), part.map(() => 1));
	}
});

test("a wand has the charges and the recovery of its text", opts, () => {
	const c = newCharacter({ruleset: "2024", name: "Cara"});
	const inventory = [{id: "w", ref: "wand of magic missiles|xdmg", qty: 1, equipped: true, attuned: false, notes: null}];
	const [wand] = file(validateCharacter({...c, inventory, state: {...c.state, resourcesUsed: {"item:w": 2}}})).items;
	assert.deepEqual([wand.type, wand.system.type.value], ["equipment", "wand"]);
	assert.deepEqual(wand.system.uses, {max: "7", spent: 2, recovery: [{period: "dawn", type: "formula", formula: "1d6+1"}]});
});
