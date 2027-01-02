// Every feature that a real subclass names with a reference reaches the character, and the ones that the player picks
// change nothing.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex, classKey, getClassFeature, getSubclassFeature} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let idx;

test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

const result = (cls, sub, level, more = {}) => evaluate({
	...newCharacter({ruleset: idx.classes.get(cls).edition === "one" ? "2024" : "2014", name: "Nested"}), levels: Array.from({length: level}, () => ({class: cls, hp: null})), subclasses: {[cls]: sub}, ...more,
}, idx);
/** The abilities 14 for Dexterity, 16 for Charisma, and 10 for the others. */
const SCORES = {abilities: {method: "manual", base: {str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 16}, rolled: null}};
const sheet = (cls, sub, level = 3) => result(cls, `${cls}|${sub}`, level, SCORES).sheet;

/** The features that an entry names, without the blocks from which the player chooses with a Decision. */
function named (node, out = []) {
	if (Array.isArray(node)) node.forEach(child => named(child, out));
	else if (node && typeof node === "object") {
		if (node.type === "options" && node.count >= 1) return out;
		if (node.type === "refSubclassFeature") out.push(getSubclassFeature(idx, node.subclassFeature));
		else if (node.type === "refClassFeature") out.push(getClassFeature(idx, node.classFeature));
		else Object.values(node).forEach(child => named(child, out));
	}
	return out;
}

test("the character has every feature of its subclass once", opts, () => {
	const missing = [];
	const twice = [];
	let nested = 0;
	for (const [key, sc] of idx.subclasses) {
		const cls = classKey({name: sc.className, source: sc.classSource});
		if (!idx.classes.has(cls)) continue;
		const res = result(cls, key, 20);
		assert.equal(res.sheet.classes[0]?.subclass?.key, key);
		const wanted = new Set();
		const reach = f => {
			if (!f || wanted.has(f)) return;
			wanted.add(f);
			named(f.entries).forEach(reach);
		};
		(sc.subclassFeatures || []).forEach(ref => reach(getSubclassFeature(idx, ref)));
		const own = res.features.filter(f => f.subclass);
		for (const f of wanted) if (!own.some(o => o.name === f.name && o.source === f.source)) missing.push(`${key}: ${f.name}`);
		const deep = res.features.filter(f => f.nested);
		nested += deep.length;
		for (const f of deep) if (own.filter(o => o.name === f.name && o.origin.level === f.origin.level).length > 1) twice.push(`${key}: ${f.name}`);
	}
	assert.deepEqual([missing, twice], [[], []]);
	assert.ok(nested > 100, `${nested} features behind more than one reference`);
});

test("features behind two references change the sheet where they are always on", opts, () => {
	const bard = sheet("bard|xphb", "dance|xphb");
	assert.deepEqual([bard.ac.value, bard.ac.label], [15, "Unarmored Defense"]);
	assert.equal(sheet("bard|xphb", "lore|xphb").ac.value, 12);
	assert.equal(sheet("monk|xphb", "shadow|xphb").senses.darkvision, 60);
	assert.equal(sheet("monk|xphb", "mercy|xphb").senses.darkvision, undefined);
	const psi = sub => sheet("fighter|xphb", sub).resources.filter(r => r.name === "Telekinetic Movement").map(r => [r.max, r.recharge]);
	assert.deepEqual([psi("psi warrior|xphb"), psi("psi warrior|tce")], [[[1, "short"]], [[1, "short"]]]);
});

test("a model, a form and an effect that the player picks change nothing", opts, () => {
	for (const [cls, sub] of [["artificer|tce", "armorer|tce"], ["artificer|efa", "armorer|efa"], ["druid|phb", "stars|tce"], ["druid|xphb", "stars|xphb"], ["bard|phb", "swords|xge"], ["paladin|xphb", "noble genies|frhof"], ["sorcerer|xphb", "spellfire|frhof"]]) {
		const res = result(cls, `${cls}|${sub}`, 6, SCORES);
		const picks = res.features.filter(f => f.nested && f.subclass);
		assert.ok(picks.length > 1 && picks.every(f => f.state === "choice"), sub);
		const {resist, senses, speed, resources} = res.sheet;
		assert.deepEqual([resist, senses, speed], [[], {}, {walk: 30}], sub);
		assert.ok(!resources.some(r => picks.some(f => r.origin?.name === f.name)), sub);
	}
});

test("the armor model of the armorer gives its speed and its counters, and only those", opts, () => {
	const INT = {abilities: {method: "manual", base: {str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10}, rolled: null}};
	const at = (cls, sub, level, pick) => result(cls, `${cls}|${sub}`, level, {...INT, state: {...newCharacter({}).state, ...(pick ? {modes: {[`armor-model:${cls}`]: pick}} : {})}});
	const uses = (cls, sub, level, pick) => {
		const plain = new Set(["Infused Items", "Magic Items", "Flash of Genius", "Spell-Storing Item", "Tinker's Magic", "Magic Item Tinker: Drain Magic Item", "Magic Item Tinker: Transmute Magic Item"]);
		const {speed, resources} = at(cls, sub, level, pick).sheet;
		return [speed.walk, ...resources.filter(r => !plain.has(r.name)).map(r => `${r.name} ${r.max}`)];
	};
	for (const [cls, sub, level, pick, expected] of [
		["artificer|tce", "armorer|tce", 3, "guardian", [30, "Defensive Field 2"]],
		["artificer|tce", "armorer|tce", 3, "infiltrator", [35]],
		["artificer|tce", "armorer|tce", 15, "guardian", [30, "Defensive Field 5", "Guardian 5"]],
		["artificer|tce", "armorer|tce", 15, "infiltrator", [35]],
		["artificer|efa", "armorer|tce", 15, "infiltrator", [35]],
		["artificer|efa", "armorer|efa", 3, "dreadnaught", [30, "Dreadnaught: Giant Stature 3"]],
		["artificer|efa", "armorer|efa", 3, "guardian", [30]],
		["artificer|efa", "armorer|efa", 3, "infiltrator", [35]],
		["artificer|efa", "armorer|efa", 15, "dreadnaught", [30, "Dreadnaught: Giant Stature 3"]],
		["artificer|efa", "armorer|efa", 15, "guardian", [30, "Perfected Armor: Guardian 3"]],
		["artificer|efa", "armorer|efa", 15, "infiltrator", [35, "Perfected Armor: Infiltrator 3"]],
	]) assert.deepEqual(uses(cls, sub, level, pick), expected, `${cls} ${sub} ${level} ${pick}`);
	for (const [cls, sub] of [["artificer|tce", "armorer|tce"], ["artificer|efa", "armorer|efa"]]) for (const level of [3, 15]) {
		const none = at(cls, sub, level);
		const [mode] = none.sheet.modes;
		// What a rest gives back while a model is not in use is what the model has while it is in use.
		const all = none.sheet.modes[0].options.map(o => at(cls, sub, level, o.value).sheet);
		const known = new Set([...none.sheet.resources, ...none.sheet.idleCounters].map(r => `${r.id} ${r.max} ${r.recharge}`));
		for (const s of all) {
			for (const r of s.resources) assert.ok(known.has(`${r.id} ${r.max} ${r.recharge}`), r.id);
			assert.deepEqual(new Set([...s.resources, ...s.idleCounters].map(r => r.id)), new Set([...none.sheet.resources, ...none.sheet.idleCounters].map(r => r.id)));
		}
		assert.equal(mode.value, null);
		assert.deepEqual(all.map(s => s.modes[0].value), mode.options.map(o => o.value));
	}
});
