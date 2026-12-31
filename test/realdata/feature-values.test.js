// Resistances, immunities, senses and speeds from the text of class features, compared with the always-on effects of the Foundry
// files of a real 5etools copy. The app does not read these files.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {fixedValues} from "../../shared/engine/fixed-values.js";
import {newCharacter} from "../../shared/character.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let idx;
const lc = s => String(s ?? "").toLowerCase();
const id = f => [f.name, f.source, f.className, f.subclassShortName, f.level].map(lc).join("|");

test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

/** Always on in the Foundry files, but the text does not give a value that is always on, or the app has it already. */
const DIFFERENT = new Map([
	["fast movement|phb", "only without heavy armor: curated.js"],
	["fast movement|xphb", "only without heavy armor: curated.js"],
	["unarmored movement|phb", "only without armor: the class table"],
	["unarmored movement|xphb", "only without armor: the class table"],
	["roving|xphb", "only without heavy armor: curated.js. The other speeds come from the text."],
	["dragon wings|phb", "only after an action"],
	["self-restoration|xphb", "hunger and thirst are no conditions of the sheet"],
	["transmuter's stone|au", "a choice, for the one who carries the stone"],
	["pet specialization|wow", "a choice"],
]);

/** What a change of a Foundry effect gives, in short words: "resist fire", "sense darkvision 60", "speed walk". */
function factOf ({key, value}) {
	const k = String(key).split(".");
	if (/\.traits\.dr\b/.test(key)) return `resist ${lc(value)}`;
	if (/\.traits\.di\b/.test(key)) return `immune ${lc(value)}`;
	// The files name the poison for the condition too.
	if (/\.traits\.ci\b/.test(key)) return `immune ${{diseased: "disease", poison: "poisoned"}[value] || lc(value)}`;
	if (/attributes\.senses\b/.test(key)) return `sense ${lc(k.at(-1))} ${value}`;
	if (/attributes\.movement\.(walk|bonus)$/.test(key)) return `speed walk ${value}`;
	if (/attributes\.movement\.(speeds\.)?(climb|swim|fly|burrow)$/.test(key)) return `speed ${k.at(-1)}`;
	return null;
}

test("the text gives what the Foundry files have as always on", opts, async () => {
	const files = JSON.parse(await fs.readFile(path.join(dir, "data/class/foundry.json"), "utf8"));
	const own = new Map([...idx.classFeatures.values(), ...idx.subclassFeatures.values()].map(f => [id(f), f]));
	let same = 0;
	const other = new Set();
	for (const entry of [...files.classFeature, ...files.subclassFeature]) {
		const facts = (entry.effects || []).filter(e => e.transfer === true && !e.disabled).flatMap(e => e.changes || []).map(factOf).filter(Boolean);
		if (!facts.length) continue;
		const f = own.get(id(entry));
		assert.ok(f, id(entry));
		const v = fixedValues(f);
		const read = new Set([...v.resist.map(x => `resist ${x}`), ...[...v.immune, ...v.conditionImmune].map(x => `immune ${x}`), ...v.senses.map(s => `sense ${s.sense} ${s.feet}`), ...v.speeds.map(s => `speed ${s.mode}`), `speed walk ${v.walk}`]);
		if (facts.every(x => read.has(x))) ++same;
		else other.add(`${lc(entry.name)}|${lc(entry.source)}`);
	}
	assert.deepEqual([...other].filter(k => !DIFFERENT.has(k)), []);
	assert.ok(same >= 10, `${same} features with the same values`);
});

test("features for a time, with a choice or with a limit give nothing", opts, () => {
	const names = new Set(["Rage", "Superior Defense", "Wild Shape", "Steady Aim", "Umbral Form", "Rage of the Gods", "Aspect of the Wilds", "Bestial Soul", "Bladesong", "Avenging Angel", "Revelation in Flesh", "Spirit Projection", "Superior Dread", "Ghost Walk", "The Third Eye", "Transmuter's Stone", "Lunar Empowerment", "Nature's Ward", "Fiendish Resilience", "Elemental Affinity", "Dread Allegiance", "Dragon Wings", "Wings Unfurled", "Exalted Champion", "Mortal Bulwark", "Noble Scion", "Crown of Spellfire", "Stormborn"]);
	const found = [...idx.classFeatures.values(), ...idx.subclassFeatures.values()].filter(f => names.has(f.name));
	assert.deepEqual([...names].filter(n => !found.some(f => f.name === n)), [], "the data has each of them");
	for (const f of found) {
		const v = fixedValues(f);
		assert.deepEqual([v.resist, v.senses, v.speeds, v.walk], [[], [], [], 0], id(f));
	}
});

/** Read by a person: each of them is always on. The last level is that of the feature. */
const IMMUNE = {
	"ancient might|rhw|ranger|15": "exhaustion", "aura of courage|phb|paladin|10": "frightened", "aura of courage|xphb|paladin|10": "frightened",
	"aura of devotion|phb|paladin|7": "charmed", "aura of devotion|xphb|paladin|7": "charmed",
	"beguiling defenses|phb|warlock|10": "charmed", "beguiling defenses|xphb|warlock|10": "charmed", "chemical mastery|efa|artificer|15": "poisoned",
	"chemical mastery|tce|artificer|15": "poisoned", "divine health|phb|paladin|3": "disease", "fiery soul|psk|sorcerer|18": "fire",
	"fungal body|tce|druid|14": "blinded deafened frightened poisoned", "inspiring commander|frhof|fighter|18": "charmed frightened",
	"nature's ward|phb|druid|10": "disease poison poisoned", "nature's ward|xphb|druid|10": "poisoned", "psionic body|uathemysticclass|mystic|20": "disease poison poisoned",
	"purity of body|phb|monk|10": "disease poison poisoned", "saint of forge and fire|xge|cleric|17": "fire", "wind soul|xge|sorcerer|18": "lightning thunder",
};

test("only the features of the list give an immunity", opts, () => {
	const found = new Map();
	for (const f of [...idx.classFeatures.values(), ...idx.subclassFeatures.values()]) {
		const {immune, conditionImmune} = fixedValues(f);
		if (immune.length + conditionImmune.length) found.set([f.name, f.source, f.className, f.level].map(lc).join("|"), [...immune, ...conditionImmune].sort().join(" "));
	}
	assert.deepEqual(Object.fromEntries([...found].sort()), IMMUNE);
});

test("the sheet has the values of class features once", opts, () => {
	const sheet = (ruleset, cls, sub, level, species, more = {}) => evaluate({
		...newCharacter({ruleset, name: "Values"}), species: {key: species}, levels: Array.from({length: level}, () => ({class: cls, hp: null})),
		subclasses: sub ? {[cls]: `${cls}|${sub}`} : {}, ...more,
	}, idx).sheet;
	const gloom = (species, level = 3) => sheet("2024", "ranger|xphb", "gloom stalker|xphb", level, species).senses.darkvision;
	assert.deepEqual([gloom("human|xphb", 2), gloom("human|xphb"), gloom("dwarf|xphb")], [undefined, 60, 180]);
	const old = species => sheet("2014", "ranger|phb", "gloom stalker|xge", 3, species).senses.darkvision;
	assert.deepEqual([old("human|phb"), old("tiefling|phb")], [60, 90]);
	const ranger = sheet("2024", "ranger|xphb", null, 6, "human|xphb").speed;
	assert.deepEqual([ranger.walk, ranger.climb, ranger.swim], [40, 40, 40]);
	assert.equal(sheet("2024", "monk|xphb", null, 2, "human|xphb").speed.walk, 40);
	assert.equal(sheet("2024", "barbarian|xphb", null, 5, "human|xphb").speed.walk, 40);
	assert.equal(sheet("2024", "paladin|xphb", "glory|xphb", 7, "human|xphb").speed.walk, 40);
	assert.deepEqual(sheet("2024", "fighter|xphb", "psi warrior|xphb", 10, "human|xphb").resist, ["psychic"]);
	const land = sheet("2014", "druid|phb", "land|phb", 10, "yuan-ti|mpmm");
	assert.deepEqual([land.immune, land.conditionImmune], [["poison"], ["disease", "poisoned"]]);
	// The feature that introduces a subclass names this one. The model of an armor is a choice.
	assert.equal(sheet("2014", "warlock|phb", "fathomless|tce", 1, "human|phb").speed.swim, 40);
	assert.equal(sheet("2014", "artificer|tce", "armorer|tce", 3, "human|phb").speed.walk, 30);
	const storm = pick => sheet("2014", "barbarian|phb", "storm herald|xge", 6, "human|phb", {choices: {"L6:sfo:storm-soul": [`${pick}|Barbarian|PHB|Storm Herald|XGE|6`]}});
	assert.deepEqual([storm("Desert").resist, storm("Sea").resist, storm("Sea").speed.swim], [["fire"], ["lightning"], 30]);
});
