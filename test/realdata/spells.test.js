// The rules of the Spells tab against a real 5etools copy. Several of them read data fields or feature text, so
// they need data from the real build step.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {castingTimes, parseAttachedSpells, spellBoxes, preparableSpells} from "../../shared/engine/spell-list.js";
import {validateCharacter} from "../../shared/character.js";
import {parseUid} from "../../shared/util.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let idx;
const lv = (cls, n) => Array.from({length: n}, () => ({class: cls}));
const Z = {str: 10, dex: 10, con: 10, int: 16, wis: 16, cha: 16};
const ev = o => evaluate(validateCharacter({species: {key: null}, background: {key: null}, choices: {}, pools: {}, inventory: [], abilities: {method: "manual", base: Z}, ...o, ruleset: o.ruleset || "2024"}), idx);

test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

test("every spell has a casting time that the column can show", opts, () => {
	const odd = [];
	const seen = new Set();
	for (const sp of idx.spells.values()) {
		const times = castingTimes(sp);
		if (!times.length || times.some(t => t.type === "other")) odd.push(`${sp.name}|${sp.source}: ${JSON.stringify(sp.time)}`);
		times.forEach(t => seen.add(t.type));
	}
	assert.deepEqual(odd, []);
	for (const type of ["action", "bonus", "reaction", "minute", "hour"]) assert.ok(seen.has(type), type);
});

test("the classes that change their prepared spells on a long rest", opts, () => {
	const rule = (cls, ruleset, level = 5, sub = null) => {
		const r = ev({ruleset, levels: lv(cls, level), subclasses: sub ? {[cls]: sub} : {}});
		const block = r.sheet.spellcasting.classes.find(b => b.classKey === cls);
		assert.ok(block, `${cls} has no spellcasting`);
		return block.prepareChange;
	};
	for (const cls of ["cleric|xphb", "druid|xphb", "wizard|xphb"]) assert.equal(rule(cls, "2024"), "all", cls);
	for (const cls of ["paladin|xphb", "ranger|xphb"]) assert.equal(rule(cls, "2024"), "one", cls);
	for (const cls of ["bard|xphb", "sorcerer|xphb", "warlock|xphb"]) assert.equal(rule(cls, "2024"), null, cls);
	for (const cls of ["cleric|phb", "druid|phb", "paladin|phb", "wizard|phb", "artificer|tce"]) assert.equal(rule(cls, "2014"), "all", cls);
	for (const cls of ["bard|phb", "ranger|phb", "sorcerer|phb", "warlock|phb"]) assert.equal(rule(cls, "2014"), null, cls);
	assert.equal(rule("artificer|efa", "2024"), "all");
	assert.equal(rule("fighter|xphb", "2024", 3, "fighter|xphb|eldritch knight|xphb"), null);
	assert.equal(rule("rogue|phb", "2014", 3, "rogue|phb|arcane trickster|phb"), null);
});

test("a cleric could prepare the whole list up to its highest level, a wizard the spellbook", opts, () => {
	const cleric = ev({levels: lv("cleric|xphb", 5), subclasses: {"cleric|xphb": "cleric|xphb|life|xphb"}});
	const list = preparableSpells(cleric, idx, "cleric|xphb");
	assert.ok(list.rows.length > 40, `only ${list.rows.length} spells`);
	assert.equal(list.maxLevel, 3);
	assert.ok(list.rows.every(r => r.level >= 1 && (r.level <= 3 || r.always != null)));
	assert.ok(list.rows.some(r => r.always === "Life Domain"), "domain spells are always prepared");
	assert.ok(list.rows.every(r => idx.spells.get(r.key)));

	const open = ev({levels: lv("wizard|xphb", 3)});
	const book = open.pools.find(p => p.id === "spells:wizard|xphb:book").options.slice(0, 6).map(o => o.value);
	const wizard = ev({levels: lv("wizard|xphb", 3), pools: {"spells:wizard|xphb:book": book, "spells:wizard|xphb:prepared": book.slice(0, 2)}});
	const own = preparableSpells(wizard, idx, "wizard|xphb");
	assert.deepEqual(own.rows.map(r => r.key).sort(), [...book].sort());
	assert.equal(own.rows.filter(r => r.prepared).length, 2);
});

test("the spells of every item can be read, and the data has almost all of them", opts, () => {
	let items = 0;
	let spells = 0;
	let found = 0;
	const empty = [];
	for (const item of [...idx.items.values()]) {
		if (!item.attachedSpells) continue;
		++items;
		const parsed = parseAttachedSpells(item.attachedSpells);
		if (!parsed.spells.length) empty.push(item.name);
		for (const s of parsed.spells) {
			++spells;
			if (idx.spells.get(parseUid(s.uid, "PHB").key)) ++found;
		}
	}
	assert.ok(items > 100, `only ${items} items with spells`);
	assert.deepEqual(empty, []);
	assert.ok(found / spells > 0.97, `${found} of ${spells} spells found`);
});

test("a granted spell uses the ability of its class, and none when nothing names one", opts, () => {
	// The subclass data of a domain names no ability.
	const cleric = ev({levels: lv("cleric|xphb", 5), subclasses: {"cleric|xphb": "cleric|xphb|light|xphb"}});
	const [block] = cleric.sheet.spellcasting.classes;
	assert.ok(block.grants.length > 3);
	assert.ok(block.grants.every(g => g.ability === "wis" && g.dc === block.dc));
	const boxes = spellBoxes(cleric, idx);
	assert.ok(boxes.boxes[0].groups.flatMap(g => g.rows).filter(r => r.from).every(r => r.from.name === "Light Domain" && !r.differs));
	// The Circlet of Blasting and similar items name no ability. No granted spell gets the ability of another source.
	const worn = ev({levels: lv("cleric|xphb", 5), inventory: [{id: "blast", ref: "circlet of blasting|xdmg", qty: 1, equipped: true}]});
	assert.deepEqual(worn.sheet.spellcasting.itemSpells.map(g => g.key), ["scorching ray|xphb"]);
	for (const g of worn.sheet.spellcasting.itemSpells) assert.equal(g.ability, null);
});
