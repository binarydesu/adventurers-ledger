// Spell scrolls against a real 5etools copy. The DCs, the attack bonus and the savant discount are read from the
// text of the data, so they need data from the real build step.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex, getClassFeature} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {scrollLevel, scrollNumbers, scrollSpells, COPY_PER_LEVEL} from "../../shared/engine/scrolls.js";
import {validateCharacter} from "../../shared/character.js";
import {stripTags, entKey} from "../../shared/util.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let idx;
const Z = {str: 10, dex: 10, con: 10, int: 16, wis: 14, cha: 12};
const NAMES = {
	2014: level => `spell scroll (${level ? ["1st", "2nd", "3rd"][level - 1] || `${level}th` : "cantrip"}${level ? " level" : ""})|dmg`,
	2024: level => `spell scroll (${level ? `level ${level}` : "cantrip"})|xdmg`,
};

/** The scroll info of one spell for a character with `levels` levels of a class. */
function info ({ruleset, cls, levels, sub = null, spell, book = ruleset, pools = {}}) {
	const sp = idx.spells.get(spell);
	assert.ok(sp, `no spell ${spell}`);
	const res = evaluate(validateCharacter({
		ruleset, species: {key: null}, background: {key: null}, choices: {}, pools, abilities: {method: "manual", base: Z},
		levels: Array.from({length: levels}, () => ({class: cls})), subclasses: sub ? {[cls]: sub} : {},
		inventory: [{id: "s", ref: NAMES[book](sp.level), spell, qty: 1}],
	}), idx);
	const entry = res.sheet.inventory[0];
	assert.ok(entry?.scroll, `no scroll ${NAMES[book](sp.level)}`);
	return entry.scroll;
}

test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

test("the spell scrolls of both books are scrolls, and an enspelled staff is none", opts, () => {
	const scrolls = [...idx.items.values()].filter(i => scrollLevel(i) !== null);
	assert.deepEqual([...new Set(scrolls.map(i => i.source))].sort(), ["DMG", "XDMG"]);
	assert.equal(scrolls.length, 20);
	const staff = idx.items.get("enspelled staff (level 1)|xdmg");
	assert.equal(staff?.spellScrollLevel, 1, "the data gives the staff a spell level");
	assert.equal(scrollLevel(staff), null);
	assert.deepEqual(["dmg", "xdmg"].map(s => idx.sourceById.get(s)?.edition), ["2014", "2024"]);
});

test("every scroll states its DCs and its attack bonus, in the words of both books", opts, () => {
	const save = [13, 13, 13, 15, 15, 17, 17, 18, 18, 19];
	const attack = [5, 5, 5, 7, 7, 9, 9, 10, 10, 11];
	for (const ruleset of ["2014", "2024"]) {
		for (let level = 0; level <= 9; level++) {
			const held = idx.items.get(NAMES[ruleset](level));
			// A cantrip never goes into a spellbook, so its scroll states no DC for a copy.
			assert.deepEqual(scrollNumbers(idx, ruleset, held), {checkDc: 10 + level, saveDc: save[level], attack: attack[level], copyDc: level ? 10 + level : null}, `${ruleset} ${level}`);
		}
	}
});

test("both wizard texts ask the hours and the coins per spell level that the app uses", opts, () => {
	for (const source of ["PHB", "XPHB"]) {
		const feature = getClassFeature(idx, `Spellcasting|Wizard|${source}|1`);
		const text = stripTags(JSON.stringify(feature.entries));
		assert.match(text, new RegExp(`For each level of the spell, the \\w+ takes ${COPY_PER_LEVEL.hours} hours and costs ${COPY_PER_LEVEL.gp} gp`, "i"), source);
	}
});

test("readable, ability check and unreadable for real classes", opts, () => {
	const wiz = {ruleset: "2024", cls: "wizard|xphb", levels: 5};
	assert.equal(info({...wiz, spell: "fireball|xphb"}).state, "ready");
	assert.deepEqual(info({...wiz, spell: "polymorph|xphb"}).check, {ability: "int", bonus: 3, dc: 14});
	assert.equal(info({...wiz, spell: "cure wounds|xphb"}).state, "unreadable");
	// A scroll of the other book follows the text of the rules year of the character.
	assert.equal(info({ruleset: "2014", cls: "wizard|phb", levels: 5, spell: "polymorph|phb", book: "2024"}).state, "check");
	assert.equal(info({ruleset: "2024", cls: "cleric|xphb", levels: 1, spell: "cure wounds|xphb"}).state, "ready");
	// A 2014 paladin has its list from the first level, but casts no spell yet.
	assert.equal(info({ruleset: "2014", cls: "paladin|phb", levels: 1, spell: "bless|phb"}).state, "check");
	assert.equal(info({ruleset: "2014", cls: "fighter|phb", levels: 3, sub: "fighter|phb|eldritch knight|phb", spell: "magic missile|phb"}).state, "ready");
	assert.equal(info({ruleset: "2014", cls: "fighter|phb", levels: 3, spell: "magic missile|phb"}).state, "unreadable");
});

test("domain spells and patron spells count as spells of the class", opts, () => {
	assert.equal(info({ruleset: "2014", cls: "cleric|phb", levels: 5, sub: "cleric|phb|light|phb", spell: "fireball|phb"}).state, "ready");
	assert.equal(info({ruleset: "2014", cls: "cleric|phb", levels: 5, sub: "cleric|phb|life|phb", spell: "fireball|phb"}).state, "unreadable");
	assert.equal(info({ruleset: "2014", cls: "warlock|phb", levels: 5, sub: "warlock|phb|fiend|phb", spell: "fireball|phb"}).state, "ready");
});

test("copy: the wizard pays by the level, and a 2014 savant of the school pays half", opts, () => {
	const plain = info({ruleset: "2024", cls: "wizard|xphb", levels: 5, spell: "fireball|xphb"});
	assert.deepEqual([plain.copy.dc, plain.copy.gp, plain.copy.hours, plain.copy.halved], [13, 150, 6, false]);
	const savant = info({ruleset: "2014", cls: "wizard|phb", levels: 5, sub: "wizard|phb|evocation|phb", spell: "fireball|phb"});
	assert.deepEqual([savant.copy.dc, savant.copy.gp, savant.copy.hours, savant.copy.halved], [13, 75, 3, true]);
	const other = info({ruleset: "2014", cls: "wizard|phb", levels: 5, sub: "wizard|phb|evocation|phb", spell: "fly|phb"});
	assert.deepEqual([other.copy.gp, other.copy.halved], [150, false]);
	// The 2024 savant gives free spells, not a discount.
	assert.equal(info({ruleset: "2024", cls: "wizard|xphb", levels: 5, sub: "wizard|xphb|evoker|xphb", spell: "fireball|xphb"}).copy.halved, false);
	// Too high to prepare, in the book already, or no wizard: no copy.
	assert.equal(info({ruleset: "2024", cls: "wizard|xphb", levels: 5, spell: "polymorph|xphb"}).copy, null);
	assert.equal(info({ruleset: "2024", cls: "wizard|xphb", levels: 5, spell: "fireball|xphb", pools: {"spells:wizard|xphb:book": ["fireball|xphb"]}}).copy, null);
	assert.equal(info({ruleset: "2024", cls: "sorcerer|xphb", levels: 5, spell: "fireball|xphb"}).copy, null);
});

test("the picker offers the spells of one level, each name in the version of the rules year", opts, () => {
	for (const ruleset of ["2014", "2024"]) {
		const list = scrollSpells(idx, {ruleset, level: 3});
		assert.ok(list.length > 40, `${ruleset}: only ${list.length}`);
		assert.ok(list.every(s => s.spell.level === 3 && idx.spells.get(s.key) === s.spell && s.key === entKey(s.spell.name, s.spell.source)));
		assert.equal(list.filter(s => s.spell.name === "Fireball").length, 1, ruleset);
	}
});
