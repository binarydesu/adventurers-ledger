// The attacks that features create, and the actions that take the place of an attack, against a real 5etools copy.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let idx;

test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

const base = {str: 10, dex: 16, con: 14, int: 18, wis: 12, cha: 14};
function heroOf (cls, subclass, level, more = {}) {
	return {
		...newCharacter({ruleset: cls.endsWith("|xphb") || cls.endsWith("|efa") ? "2024" : "2014", name: "Blade"}), abilities: {method: "manual", base},
		species: {key: "human|phb"}, levels: Array.from({length: level}, () => ({class: cls, hp: null})), subclasses: subclass ? {[cls]: subclass} : {}, ...more,
	};
}
const sheetOf = (...args) => evaluate(heroOf(...args), idx).sheet;
const shown = ({attacks}) => attacks.filter(a => a.ofFeature).map(a => [a.name, a.toHit, a.damage, a.range || a.reach]);

test("the weapons of subclasses", opts, () => {
	assert.deepEqual(shown(sheetOf("rogue|phb", "rogue|phb|soulknife|tce", 5)), [["Psychic Blades", 6, "1d6+3", "60"]]);
	assert.deepEqual(shown(sheetOf("rogue|xphb", "rogue|xphb|soulknife|xphb", 5)), [["Psychic Blade", 6, "1d6+3", "60/120"]]);
	assert.deepEqual(shown(sheetOf("barbarian|phb", "barbarian|phb|beast|tce", 5)), [["Bite", 3, "1d8", 5], ["Claws", 3, "1d6", 5], ["Tail", 3, "1d8", 10]]);
	assert.deepEqual(shown(sheetOf("monk|phb", "monk|phb|sun soul|xge", 6)), [["Radiant Sun Bolt", 6, "1d6+3", "30"]]);
	assert.deepEqual(shown(sheetOf("monk|phb", "monk|phb|astral self|tce", 6)), [["Arms of the Astral Self", 6, "1d6+3", 10]]);
});

test("the weapon of each armor model uses Intelligence", opts, () => {
	const found = [];
	for (const [cls, subclass] of [["artificer|tce", "artificer|tce|armorer|tce"], ["artificer|efa", "artificer|efa|armorer|efa"]]) {
		const [mode] = sheetOf(cls, subclass, 5).modes;
		for (const {value} of mode.options) assert.ok(sheetOf(cls, subclass, 5, {state: {modes: {[mode.id]: value}}}).attacks.every(a => !a.when), `${value} is always there`);
		for (const {value} of mode.options) found.push(...shown(sheetOf(cls, subclass, 5, {state: {modes: {[mode.id]: value}}})).map(([, toHit, damage]) => `${value} ${toHit} ${damage}`));
	}
	assert.deepEqual(found.sort(), ["dreadnaught 7 1d10+4", "guardian 7 1d8+4", "guardian 7 1d8+4", "infiltrator 7 1d6+4", "infiltrator 7 1d6+4"]);
});

test("the unarmed strike of the College of Dance", opts, () => {
	const {toHit, damage} = sheetOf("bard|xphb", "bard|xphb|dance|xphb", 5).attacks.at(-1);
	assert.deepEqual([toHit, damage], [6, "1d8+3"]);
});

test("feats with a better unarmed strike", opts, () => {
	const attacksOf = feat => {
		const cls = feat.endsWith("|xphb") ? "fighter|xphb" : "fighter|phb";
		return sheetOf(cls, null, 5, {pools: {"extra:feats": [feat]}}).attacks.map(a => `${a.name} ${a.damage}`);
	};
	assert.deepEqual(attacksOf("tavern brawler|phb"), ["Unarmed Strike 1d4"]);
	assert.deepEqual(attacksOf("tavern brawler|xphb"), ["Unarmed Strike 1d4"]);
	assert.deepEqual(attacksOf("unarmed fighting|xphb"), ["Unarmed Strike 1d8"]);
	assert.deepEqual(attacksOf("dragon hide|xge"), ["Dragon Hide 1d4", "Unarmed Strike 1"]);
});

test("features that take the place of an attack, and features with rare words", opts, () => {
	const cases = [
		["action", "Breath Weapon", "fighter|phb", null, 5, {species: {key: "dragonborn (gem)|ftd"}}],
		["action", "Breath Weapon", "fighter|xphb", null, 5, {species: {key: "dragonborn|xphb"}}],
		["action", "Metallic Breath Weapon", "fighter|phb", null, 5, {species: {key: "dragonborn (metallic)|ftd"}}],
		["action", "Sacred Weapon", "paladin|xphb", "paladin|xphb|devotion|xphb", 3],
		["action", "Vow of Enmity", "paladin|xphb", "paladin|xphb|vengeance|xphb", 3],
		["action", "Breath of the Dragon", "monk|phb", "monk|phb|ascendant dragon|ftd", 3],
		["action", "Divine Intervention", "cleric|phb", "cleric|phb|life|phb", 10],
		["bonus", "Fast Hands", "rogue|phb", "rogue|phb|thief|phb", 3],
		["bonus", "Mage Hand Legerdemain", "rogue|phb", "rogue|phb|arcane trickster|phb", 3],
		["reaction", "Vigilant Defender", "fighter|phb", "fighter|phb|cavalier|xge", 18],
		["action", "Spell-Storing Item", "artificer|tce", null, 11],
		["action", "Spell-Storing Item", "artificer|efa", null, 11],
	];
	const missing = cases.filter(([type, name, ...hero]) => !sheetOf(...hero).actions.rows.some(r => r.type === type && r.name === name));
	assert.deepEqual(missing.map(([, name, cls]) => `${name} ${cls}`), []);
});

test("the attacks of a bonus action and a reaction", opts, () => {
	const inventory = [["sword", "longsword|phb"], ["staff", "quarterstaff|phb"], ["bow", "shortbow|phb"]].map(([id, ref]) => ({id, ref, qty: 1, equipped: true}));
	const attackOf = (type, name, ...args) => {
		const row = sheetOf(...args).actions.rows.find(r => r.type === type && r.name === name);
		return row?.attack && [row.attack.with?.name, row.attack.damage, row.attackWith?.length || 1];
	};
	const withFeat = (...feats) => ({inventory, pools: {"extra:feats": feats}});
	assert.deepEqual(attackOf("bonus", "Flurry of Blows", "monk|phb", null, 5), ["Unarmed Strike", "1d6+3", 1]);
	assert.deepEqual(attackOf("bonus", "Bonus Unarmed Strike", "monk|xphb", null, 5), ["Unarmed Strike", "1d8+3", 1]);
	assert.deepEqual(attackOf("bonus", "Psychic Blades", "rogue|phb", "rogue|phb|soulknife|tce", 5), ["Psychic Blades", "1d4+3", 1]);
	assert.deepEqual(attackOf("bonus", "Frenzy", "barbarian|phb", "barbarian|phb|berserker|phb", 5, {inventory}), ["Longsword", "1d8", 3]);
	assert.deepEqual(attackOf("bonus", "Polearm Master", "fighter|phb", null, 5, withFeat("polearm master|phb")), ["Quarterstaff", "1d4", 1]);
	assert.deepEqual(attackOf("reaction", "Sentinel", "fighter|phb", null, 5, withFeat("sentinel|phb")), ["Longsword", "1d8", 3]);
	assert.equal(attackOf("bonus", "Dual Wielder", "fighter|xphb", null, 5, withFeat("dual wielder|xphb")), undefined);
});
