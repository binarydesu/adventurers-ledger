import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {newCharacter, validateCharacter, ValidationError} from "../../shared/character.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {scrollLevel, scrollNumbers, scrollSpells, setScrollSpell, copyCost, readScroll, copyScroll} from "../../shared/engine/scrolls.js";
import {moveEntry} from "../../shared/engine/bags.js";
import {buy} from "../../shared/engine/shop.js";
import {parseNewItem, applyItemPatch, creditEntry, takeEntry, newTreasury} from "../../shared/treasury.js";
import {parseDrop, releaseFromDrop} from "../../shared/loot.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {importFoundryActor} from "../../shared/foundry/import.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const entry = (id, extra) => ({id, qty: 1, equipped: false, attuned: false, notes: null, ...extra});
const scroll = (id, level, spell, extra = {}) => entry(id, {ref: `test scroll (level ${level})|tst`, ...(spell ? {spell} : {}), ...extra});

/** A level 3 wizard (spell levels up to 2). INT 16, Arcana proficiency: check +3, Arcana +5. */
function wizard (inventory, extra = {}) {
	return {
		...newCharacter({ruleset: "2024", name: "Reader"}),
		species: {key: "testling|tst"},
		abilities: {method: "manual", base: {str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10}},
		levels: [1, 2, 3].map(() => ({class: "wizard|tst", hp: null})),
		choices: {"L1:class:skill:0": ["arcana", "history"]},
		pools: {"spells:wizard|tst:book": ["shield wall|tst"], "spells:wizard|tst:prepared": ["shield wall|tst"]},
		inventory,
		...extra,
	};
}
const infoOf = (char, id, opts) => evaluate(char, idx, opts).sheet.inventory.find(i => i.id === id).scroll;

test("scrollLevel: only an item of the scroll type holds a spell of a level", () => {
	assert.equal(scrollLevel(idx.items.get("test scroll (level 0)|tst")), 0);
	assert.equal(scrollLevel(idx.items.get("test scroll (level 3)|tst")), 3);
	assert.equal(scrollLevel(idx.items.get("test staff of a spell|tst")), null);
	assert.equal(scrollLevel(idx.baseitems.get("dagger|tst")), null);
	for (const level of [-1, 10, 1.5, "1", null]) assert.equal(scrollLevel({type: "SC|X", spellScrollLevel: level}), null, String(level));
	assert.equal(scrollLevel(null), null);
});

test("scrollNumbers: the DCs and the attack bonus come from the text of the rules year of the character", () => {
	const held = idx.items.get("test scroll (level 1)|tst");
	assert.deepEqual(scrollNumbers(idx, "2024", held), {checkDc: 12, saveDc: 12, attack: 4, copyDc: 2});
	// A 2014 character follows the 2014 text, whatever book the scroll is from, and the other way round.
	assert.deepEqual(scrollNumbers(idx, "2014", held), {checkDc: 22, saveDc: 14, attack: 6, copyDc: 23});
	assert.deepEqual(scrollNumbers(idx, "2024", idx.items.get("old test scroll (level 3)|ts1")), {checkDc: 30, saveDc: 16, attack: 8, copyDc: 14});
	// No scroll of that level in the books of that year: the held scroll counts.
	assert.deepEqual(scrollNumbers(idx, "2014", idx.items.get("test scroll (level 2)|tst")), {checkDc: 13, saveDc: 12, attack: 4, copyDc: 40});
});

test("scrollNumbers: a text that states no number gives none", () => {
	const empty = {checkDc: null, saveDc: null, attack: null, copyDc: null};
	const own = {name: "Blank", source: "NONE", type: "SC|NONE", spellScrollLevel: 8, entries: ["Nothing here.", {type: "list", items: [7, null]}]};
	assert.deepEqual(scrollNumbers(idx, "2024", own), empty);
	assert.deepEqual(scrollNumbers(idx, "2024", {...own, entries: "no list"}), empty);
});

test("a scroll without a spell, and with a spell that the data does not have", () => {
	const char = wizard([scroll("a", 1), scroll("b", 1, "gone|tst"), scroll("c", 1, "burst|tst"), entry("d", {ref: "dagger|tst", spell: "bolt|tst"})]);
	assert.equal(infoOf(char, "a").state, "none");
	assert.equal(infoOf(char, "a").level, 1);
	assert.equal(infoOf(char, "b").state, "missing");
	// A level 2 spell is not on a level 1 scroll.
	assert.equal(infoOf(char, "c").state, "none");
	assert.equal(infoOf(char, "d"), undefined);
});

test("readable: a spell of a class list, up to the level that the character can cast", () => {
	const info = infoOf(wizard([scroll("a", 1, "bolt|tst")]), "a");
	assert.equal(info.state, "ready");
	assert.equal(info.name, "Bolt");
	assert.equal(info.check, null);
	assert.deepEqual([info.saveDc, info.attack], [12, 4]);
	assert.equal(info.concentration, false);
	assert.equal(infoOf(wizard([scroll("a", 2, "blur test|tst")]), "a").concentration, true);
	// A cantrip is never above what the character can cast.
	assert.equal(infoOf(wizard([scroll("a", 0, "spark|tst")]), "a").state, "ready");
});

test("check: a spell of a class list above that level needs a check with the spellcasting ability", () => {
	const info = infoOf(wizard([scroll("a", 3, "fireflies|tst")]), "a");
	assert.equal(info.state, "check");
	assert.deepEqual(info.check, {ability: "int", bonus: 3, dc: 30});
});

test("check: exhaustion (2024) and custom check bonuses change the roll", () => {
	const char = wizard([scroll("a", 3, "fireflies|tst")], {customModifiers: [{id: "m", target: "check", value: 2, note: null}], state: {...newCharacter().state, exhaustion: 1}});
	assert.equal(infoOf(char, "a").check.bonus, 3);
});

test("unreadable: a spell that is on no list of a class of the character", () => {
	const info = infoOf(wizard([scroll("a", 1, "mend wounds|tst")]), "a");
	assert.equal(info.state, "unreadable");
	assert.equal(info.check, null);
	assert.equal(info.copy, null);
	const fighter = {...newCharacter({ruleset: "2024"}), levels: [{class: "fighter|tst", hp: null}], inventory: [scroll("a", 1, "bolt|tst")]};
	assert.equal(infoOf(fighter, "a").state, "unreadable");
});

test("copy: a wizard spell of level 1 or higher that the wizard can prepare and does not have", () => {
	const info = infoOf(wizard([scroll("a", 1, "bolt|tst")]), "a");
	assert.deepEqual(info.copy, {classKey: "wizard|tst", className: "Wizard", dc: 2, bonus: 5, gp: 50, hours: 2, halved: false});
	assert.deepEqual([infoOf(wizard([scroll("a", 2, "burst|tst")]), "a").copy.gp, infoOf(wizard([scroll("a", 2, "burst|tst")]), "a").copy.hours], [100, 4]);
	// In the spellbook already, too high to prepare, a cantrip: no copy.
	assert.equal(infoOf(wizard([scroll("a", 1, "shield wall|tst")]), "a").copy, null);
	assert.equal(infoOf(wizard([scroll("a", 3, "fireflies|tst")]), "a").copy, null);
	assert.equal(infoOf(wizard([scroll("a", 0, "spark|tst")]), "a").copy, null);
	assert.equal(infoOf(wizard([scroll("a", 1, "bolt|tst")], {copiedSpells: {"wizard|tst": ["bolt|tst"]}}), "a").copy, null);
	// The sources of the character count.
	assert.equal(infoOf(wizard([scroll("a", 1, "bolt|tst")]), "a", {sourcePolicy: {mode: "blacklist", list: ["XYZ"]}}).copy.gp, 50);
});

test("copy cost: the 2014 savant of a school pays half for spells of that school", () => {
	const features = [{name: "Evocation Savant", classKey: "wizard|phb", origin: {type: "subclass", classKey: "wizard|phb"}, entries: ["Test discount: when you copy an {@filter evocation|spells} spell, your price is halved."]}];
	const spell = {level: 3, school: "V"};
	assert.deepEqual(copyCost(spell, features, "wizard|phb"), {gp: 75, hours: 3, halved: true});
	assert.deepEqual(copyCost({level: 3, school: "A"}, features, "wizard|phb"), {gp: 150, hours: 6, halved: false});
	assert.deepEqual(copyCost(spell, features, "other|phb"), {gp: 150, hours: 6, halved: false});
	assert.deepEqual(copyCost(spell, [], "wizard|phb"), {gp: 150, hours: 6, halved: false});
	assert.deepEqual(copyCost({level: 1, school: "V"}, features, "wizard|phb"), {gp: 25, hours: 1, halved: true});
});

test("the engine puts copied spells in the spellbook: the player can prepare them, and they use no pick", () => {
	const plain = evaluate(wizard([]), idx);
	const res = evaluate(wizard([], {copiedSpells: {"wizard|tst": ["bolt|tst", "fireflies|tst", "mend wounds|tst", "gone|tst"]}}), idx);
	const block = res.sheet.spellcasting.classes[0];
	// A spell above the level stays in the book. A spell of another list or without data does not count.
	assert.deepEqual(block.spellbook, ["shield wall|tst", "bolt|tst", "fireflies|tst"]);
	const options = r => r.pools.find(p => p.id === "spells:wizard|tst:prepared").options.map(o => o.value).sort();
	assert.deepEqual(options(plain), ["shield wall|tst"]);
	assert.deepEqual(options(res), ["bolt|tst", "shield wall|tst"]);
	const book = r => r.pools.find(p => p.id === "spells:wizard|tst:book");
	assert.equal(book(res).limit, book(plain).limit);
	assert.deepEqual(book(res).value, ["shield wall|tst"]);
	assert.ok(!book(res).options.some(o => o.value === "bolt|tst"), "a copied spell is no pick for the builder");
	assert.ok(!res.warnings.some(w => w.key === "warn.poolOver"));
});

test("readScroll takes one scroll away, and concentration starts only when the spell is cast", () => {
	const char = wizard([scroll("a", 2, "blur test|tst", {qty: 2}), scroll("b", 1, "bolt|tst")]);
	const cast = readScroll(char, {entryId: "a", spell: "blur test|tst", cast: true, concentration: true});
	assert.equal(cast.inventory[0].qty, 1);
	assert.equal(cast.state.concentration, "blur test|tst");
	assert.equal(char.inventory[0].qty, 2, "the input stays");
	assert.equal(char.state.concentration, null);
	const failed = readScroll(char, {entryId: "a", spell: "blur test|tst", cast: false, concentration: true});
	assert.equal(failed.inventory[0].qty, 1);
	assert.equal(failed.state.concentration, null);
	// The last scroll of an entry takes the entry along.
	assert.deepEqual(readScroll(char, {entryId: "b", spell: "bolt|tst", cast: true, concentration: false}).inventory.map(e => e.id), ["a"]);
	// Gone, used up, or with another spell now: nothing happens.
	assert.equal(readScroll(char, {entryId: "x", spell: "bolt|tst", cast: true}), null);
	assert.equal(readScroll(char, {entryId: "b", spell: "veil|tst", cast: true}), null);
	assert.equal(readScroll(wizard([scroll("b", 1, "bolt|tst", {qty: 0})]), {entryId: "b", spell: "bolt|tst", cast: true}), null);
});

test("copyScroll: a success pays, writes the spell into the book and uses the scroll", () => {
	const char = wizard([scroll("a", 1, "bolt|tst")], {currency: {cp: 0, sp: 0, ep: 0, gp: 60, pp: 0}});
	const out = copyScroll(char, {entryId: "a", spell: "bolt|tst", classKey: "wizard|tst", gp: 50, success: true});
	assert.deepEqual(out.copiedSpells, {"wizard|tst": ["bolt|tst"]});
	assert.equal(out.currency.gp, 10);
	assert.deepEqual(out.inventory, []);
	assert.deepEqual(validateCharacter(out).copiedSpells, {"wizard|tst": ["bolt|tst"]});
});

test("copyScroll: a failed check uses the scroll, and takes no coins", () => {
	const char = wizard([scroll("a", 1, "bolt|tst")], {currency: {cp: 0, sp: 0, ep: 0, gp: 60, pp: 0}});
	const out = copyScroll(char, {entryId: "a", spell: "bolt|tst", classKey: "wizard|tst", gp: 50, success: false});
	assert.deepEqual(out.inventory, []);
	assert.equal(out.currency.gp, 60);
	assert.equal(Object.hasOwn(out, "copiedSpells"), false);
});

test("copyScroll: without enough coins nothing happens", () => {
	const char = wizard([scroll("a", 1, "bolt|tst")], {currency: {cp: 99, sp: 9, ep: 0, gp: 48, pp: 0}});
	assert.equal(copyScroll(char, {entryId: "a", spell: "bolt|tst", classKey: "wizard|tst", gp: 50, success: true}), null);
});

test("setScrollSpell sets and removes the spell of one entry", () => {
	const inv = [scroll("a", 1), scroll("b", 1, "bolt|tst")];
	assert.equal(setScrollSpell(inv, "a", "veil|tst")[0].spell, "veil|tst");
	assert.equal(Object.hasOwn(setScrollSpell(inv, "b", null)[1], "spell"), false);
	assert.equal(Object.hasOwn(inv[0], "spell"), false);
});

test("scrollSpells: the spells of one level from the allowed sources of the rules year", () => {
	const names = opts => scrollSpells(idx, {ruleset: "2024", level: 3, ...opts}).map(s => s.spell.name);
	assert.ok(names().includes("Fireflies"));
	assert.ok(scrollSpells(idx, {ruleset: "2024", level: 3}).every(s => s.spell.level === 3));
	assert.deepEqual(names({policy: {mode: "blacklist", list: ["TST"]}}), []);
	const sorted = names();
	assert.deepEqual(sorted, [...sorted].sort((a, b) => a.localeCompare(b)));
});

test("validateCharacter checks the spell of a scroll and the copied spells", () => {
	const out = validateCharacter(wizard([scroll("a", 1, "Bolt|TST"), entry("b", {custom: {name: "Note"}, spell: "bolt|tst"})], {copiedSpells: {"Wizard|TST": ["Veil|TST", "veil|tst"], "empty|tst": []}}));
	assert.equal(out.inventory[0].spell, "bolt|tst");
	assert.equal(Object.hasOwn(out.inventory[1], "spell"), false, "a custom item holds no spell");
	assert.deepEqual(out.copiedSpells, {"wizard|tst": ["veil|tst"]});
	assert.deepEqual(validateCharacter(out), out, "a second run changes nothing");
	const old = validateCharacter(wizard([scroll("a", 1)]));
	assert.equal(Object.hasOwn(old.inventory[0], "spell"), false);
	assert.equal(Object.hasOwn(old, "copiedSpells"), false);
	for (const spell of [5, {}, ["a"], "<b>", "x".repeat(201)]) assert.throws(() => validateCharacter(wizard([scroll("a", 1, spell)])), ValidationError, JSON.stringify(spell));
	for (const copiedSpells of [[], "x", {"wizard|tst": "bolt|tst"}, {"wizard|tst": [5]}, {"<": ["bolt|tst"]}, {"wizard|tst": Array(301).fill("bolt|tst")}, Object.fromEntries(Array.from({length: 21}, (_, i) => [`c${i}`, ["bolt|tst"]]))]) {
		assert.throws(() => validateCharacter(wizard([], {copiedSpells})), ValidationError, JSON.stringify(copiedSpells).slice(0, 80));
	}
	// A name of Object.prototype is a name like any other.
	assert.deepEqual(validateCharacter(wizard([], {copiedSpells: {constructor: ["bolt|tst"]}})).copiedSpells, {constructor: ["bolt|tst"]});
});

test("the spell stays through bag moves and a shop purchase", () => {
	const inv = [entry("s", {custom: {name: "Case"}, bag: true}), scroll("a", 1, "bolt|tst")];
	const moved = moveEntry(inv, "a", "s");
	assert.equal(moved[1].spell, "bolt|tst");
	assert.equal(moveEntry(moved, "a", "")[1].spell, "bolt|tst");
	// A scroll with a spell is another thing than a new one from the shop.
	const bought = buy({inventory: [scroll("a", 1, "bolt|tst")], currency: {gp: 100}}, "test scroll (level 1)|tst", 100, {entryId: "a"});
	assert.deepEqual(bought.char.inventory.map(e => [e.spell || null, e.qty]), [["bolt|tst", 1], [null, 1]]);
});

test("treasury: a scroll keeps its spell, and scrolls with other spells do not join", () => {
	const item = parseNewItem({name: "Scroll", qty: 1, key: "test scroll (level 1)|tst", spell: "Bolt|TST"}, "t1");
	assert.equal(item.spell, "bolt|tst");
	assert.equal(Object.hasOwn(parseNewItem({name: "Plain", key: "dagger|tst"}, "t2"), "spell"), false);
	assert.equal(Object.hasOwn(parseNewItem({name: "No link", spell: "bolt|tst"}, "t3"), "spell"), false);
	assert.throws(() => parseNewItem({name: "Bad", key: "dagger|tst", spell: "<x>"}, "t4"));
	assert.equal(applyItemPatch(item, {qty: 2}).spell, "bolt|tst");
	assert.equal(Object.hasOwn(applyItemPatch(item, {key: "dagger|tst"}), "spell"), false, "another item holds no spell");
	assert.equal(applyItemPatch(item, {key: "test scroll (level 1)|tst"}).spell, "bolt|tst");
	assert.equal(takeEntry([{...item, qty: 2}], {itemId: "t1", qty: 1}).taken.spell, "bolt|tst");

	let n = 0;
	const makeId = () => `new${++n}`;
	const start = {inventory: [scroll("a", 1, "bolt|tst"), scroll("b", 1)]};
	const same = creditEntry(start, item, 1, makeId);
	assert.deepEqual(same.inventory.map(e => [e.id, e.spell || null, e.qty]), [["a", "bolt|tst", 2], ["b", null, 1]]);
	const other = creditEntry(start, {...item, spell: "veil|tst"}, 1, makeId);
	assert.deepEqual(other.inventory.map(e => [e.spell || null, e.qty]), [["bolt|tst", 1], [null, 1], ["veil|tst", 1]]);
	const {spell, ...blank} = item;
	assert.deepEqual(creditEntry(start, blank, 1, makeId).inventory.map(e => [e.id, e.qty]), [["a", 1], ["b", 2]]);
});

test("loot drops: a scroll in a bag keeps its spell on the way to the inventory", () => {
	let n = 0;
	const drop = parseDrop({name: "Hoard", entries: [{name: "Case", qty: 1, contents: [{name: "Scroll", qty: 1, key: "test scroll (level 1)|tst", spell: "bolt|tst"}]}]}, {id: "d", version: 1, newId: () => `id${++n}`, isId: () => false});
	const out = releaseFromDrop(newTreasury(), drop);
	const claimed = creditEntry({inventory: []}, out.items[0], 1, () => `inv${++n}`);
	assert.deepEqual(claimed.inventory.map(e => e.spell || null), [null, "bolt|tst"]);
	assert.equal(validateCharacter(wizard(claimed.inventory)).inventory[1].spell, "bolt|tst");
});

test("Foundry: the spell of a scroll and the copied spells come back", () => {
	const char = validateCharacter(wizard([scroll("a", 1, "veil|tst")], {copiedSpells: {"wizard|tst": ["bolt|tst"]}}));
	const actor = exportFoundryActor(char, evaluate(char, idx), idx);
	const names = actor.items.filter(i => i.type === "spell").map(i => i.name);
	assert.ok(names.includes("Bolt"), "a copied spell is a spell of the actor");
	const back = importFoundryActor(JSON.parse(JSON.stringify(actor)), idx).char;
	assert.equal(back.inventory[0].spell, "veil|tst");
	assert.deepEqual(back.copiedSpells, {"wizard|tst": ["bolt|tst"]});
});
