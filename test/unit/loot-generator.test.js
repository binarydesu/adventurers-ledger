// The tables of the game data (server/data/game-tables.js) and the suggestions for loot that use them.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureFiles} from "../fixtures/make-fixtures.mjs";
import {buildGameTables} from "../../server/data/game-tables.js";
import {basesFor, carriedLoot, hoardLoot, lootTables, rollAmount} from "../../shared/engine/loot-generator.js";
import {parseDrop} from "../../shared/loot.js";

const files = fixtureFiles();
const open = {allowSource: () => true, blocks: () => false};
const raw = {xdmg: files["book/book-xdmg.json"], dmg: files["book/book-dmg.json"], xmm: files["book/book-xmm.json"], loot: files["loot.json"]};
const tables = buildGameTables(raw, open);

const items = [
	{name: "Test Gem", source: "TST"}, {name: "Test Sack of Holding", source: "TST", rarity: "rare"}, {name: "Old Rare Thing", source: "TS1", rarity: "rare", edition: "classic"},
];
const bases = [{name: "Longsword", source: "TST", weapon: true, type: "M"}, {name: "Net", source: "TST", weapon: true, net: true}, {name: "Rope", source: "TST"}];
const mapOf = list => new Map(list.map(x => [`${x.name}|${x.source}`.toLowerCase(), x]));
const variant = {name: "+1 Weapon", requires: [{weapon: true}], excludes: {net: true}, inherits: {namePrefix: "+1 ", source: "TST"}};
const idx = {items: mapOf(items), baseitems: mapOf(bases), magicvariants: new Map([["+1 weapon|tst", variant]]), itemGroups: new Map()};
const base = (more = {}) => ({tables, ruleset: "2024", idx, rand: () => 1, ...more});

test("the tables come from the books by their captions", () => {
	assert.equal(tables.budget[2024].length, 20);
	assert.deepEqual(tables.budget[2024][19], [800, 1600, 2400], "a number with a comma is read as a whole");
	assert.deepEqual(tables.budget[2014][0], [20, 40, 60, 80]);
	assert.deepEqual(tables.multipliers, [[1, 1], [2, 1.5], [3, 2], [7, 3]]);
	assert.deepEqual(tables.xp.slice(0, 2), [["0", 5], ["1/8", 20]]);
	assert.deepEqual(tables.itemsByTier[0], {from: 1, to: 4, counts: [4, 3, 2, 1, 0]});
	assert.deepEqual(Object.keys(tables.loot), ["2024"]);
	assert.equal(lootTables(tables, "2014"), tables.loot[2024], "the other edition fills in");
});

test("missing and broken tables give null, not an error", () => {
	const none = buildGameTables({}, open);
	assert.deepEqual([none.xp, none.budget, none.multipliers, none.itemsByTier, none.loot], [null, {2024: null, 2014: null}, null, null, {}]);
	const table = (caption, rows) => ({data: [{type: "table", caption, rows}]});
	const broken = buildGameTables({
		xdmg: table("XP Budget per Character", [["1", "10", "20", "x"], ["2", "3"], null]), dmg: table("Encounter Multipliers", [["1", {}], "x", [2]]), xmm: table("Experience Points by Challenge Rating", [["1", "200"], [{}, []]]),
		loot: {individual: "x", hoard: [null, {source: "XDMG", table: [null, {min: "a", coins: {gp: "1d6; drop", sp: "1d1*5", cp: "0d6", xp: "1d6"}, magicItems: [{type: 5}]}]}], gems: [{type: "10", source: "XDMG", table: [5, null, "{@item |}"]}], magicItems: [{type: "arcana.rare", source: "XDMG", table: [{min: 1, max: 100, item: {}}, {choose: "x"}, {choose: {fromGroup: 7}}]}]},
	}, open);
	assert.deepEqual([broken.xp, broken.budget[2024], broken.multipliers], [null, null, null]);
	assert.deepEqual(buildGameTables({loot: {individual: [{source: "XDMG", table: [{min: 1, max: 100, coins: {gp: "1d6; drop", sp: "1d1*5", cp: "0d6", ep: "1d6 * 10"}}]}]}}, open).loot[2024].individual[0].rows, [[1, 100, {ep: "1d6*10"}]]);
	assert.deepEqual(broken.loot[2024].hoard[0].rows[0][2], {gems: null, art: null, magic: []});
	assert.deepEqual(broken.loot[2024].magic, [["arcana.rare", []]]);
	assert.doesNotThrow(() => hoardLoot(base({tables: broken}), {cr: 3, level: 3, theme: "arcana"}));
});

test("a blocked source and a blocked item leave the tables", () => {
	assert.deepEqual(buildGameTables(raw, {...open, allowSource: id => id !== "XDMG"}).loot, {});
	const less = buildGameTables(raw, {...open, blocks: (kind, e) => kind === "item" && e.name === "Test Gem"}).loot[2024];
	assert.deepEqual(less.gems, [[10, []]]);
});

test("item groups give their members, and members without a source are from the DMG", () => {
	const magicItems = [{type: "A", source: "DMG", table: [{min: 1, max: 50, item: "{@item Test Set|TST}"}, {min: 51, max: 100, choose: {fromGroup: ["Old Set"]}}]}];
	const itemGroups = [{name: "Test Set", source: "TST", items: ["Big Set|TST", "Small Set|TST"]}, {name: "Old Set", source: "DMG", items: ["Blue One"]}];
	assert.deepEqual(buildGameTables({loot: {magicItems}, itemGroups}, open).loot[2014].magic, [["A", [[1, 50, {items: ["Big Set|TST", "Small Set|TST"]}], [51, 100, {items: ["Blue One|DMG"]}]]]]);
});

test("amounts", () => {
	const low = () => 1;
	assert.equal(rollAmount("2d8*100", low), 200);
	assert.equal(rollAmount("1d4-1", low), 0);
	assert.equal(rollAmount("1d4-3", low), 0, "never below 0");
	assert.equal(rollAmount("3d6", low), 3);
});

test("what monsters carry: one roll for each monster, by its challenge rating", () => {
	assert.deepEqual(carriedLoot(base(), [{cr: 0.25, count: 3}, {cr: 9, count: 1}]), {theme: null, coins: {cp: 0, sp: 21, ep: 0, gp: 50, pp: 0}, entries: []});
	assert.deepEqual(carriedLoot(base(), []).entries, []);
	assert.equal(carriedLoot(base({tables: {}}), [{cr: 1, count: 1}]), null);
});

test("a hoard: coins, a part of them as gems or art, and items of the theme", () => {
	const arcana = hoardLoot(base(), {cr: 1, level: 2, theme: "arcana"});
	assert.equal(arcana.coins.gp, 50, "half of the 100 gp are gems");
	assert.deepEqual(arcana.entries, [{note: "10 gp", name: "Test Gem", key: "test gem|tst", qty: 5}, {note: null, name: "Test Sack of Holding", key: "test sack of holding|tst", qty: 2}]);
	const relics = hoardLoot(base(), {cr: 1, level: 2, theme: "relics"});
	assert.deepEqual([relics.coins.gp, relics.entries[0]], [50, {note: "25 gp", name: "Test cup", key: null, qty: 2}]);
	const arms = hoardLoot(base(), {cr: 1, level: 2, theme: "armaments"});
	assert.equal(arms.coins.gp, 100);
	assert.deepEqual(arms.entries, [{note: null, name: "+1 Longsword", variant: "+1 weapon|tst", base: "longsword|tst", qty: 2}]);
	const high = hoardLoot(base(), {cr: 12, level: 6, theme: "armaments"});
	assert.deepEqual([high.coins.gp, high.entries], [1000, [{note: null, name: "Test Lantern", key: null, qty: 1}]]);
	assert.equal(hoardLoot(base({tables: {}}), {cr: 1, level: 1}), null);
	// Each result fits the form of a loot drop.
	let n = 0;
	for (const loot of [arcana, relics, arms, high]) parseDrop({name: "x", ...loot}, {id: "d", version: 1, newId: () => `n${n++}`, isId: () => false});
});

test("without a table for a theme, an item of the rarity and of an allowed book takes the place", () => {
	const bare = {...tables, loot: {2024: {...tables.loot[2024], magic: tables.loot[2024].magic.filter(([id]) => id.startsWith("byLevel"))}}};
	assert.deepEqual(hoardLoot(base({tables: bare}), {cr: 1, level: 2}).entries.map(e => e.name), ["Test Sack of Holding"], "no old item for the new rules");
	assert.deepEqual(hoardLoot(base({tables: bare, allowSource: s => s !== "TST"}), {cr: 1, level: 2}).entries, []);
});

test("an item of a rarity has the name and the book of one item", () => {
	const bare = {...tables, loot: {2024: {...tables.loot[2024], magic: tables.loot[2024].magic.filter(([id]) => id.startsWith("byLevel"))}}};
	const two = {...idx, items: mapOf([{name: "Red Lamp", source: "AAA", rarity: "rare"}, {name: "Blue Lamp", source: "BBB", rarity: "rare"}])};
	let n = 0;
	const rand = max => (max === 2 ? (n++ % 2) + 1 : 1); // the first lamp, then the second one, and so on
	const {entries} = hoardLoot(base({tables: bare, idx: two, rand}), {cr: 1, level: 2});
	assert.ok(entries.length);
	for (const e of entries) assert.ok(e.key, `${e.name} is an item of the data`);
});

test("a magic form fits only the items that it names", () => {
	assert.deepEqual(basesFor(idx, variant, "2024").map(x => x.name), ["Longsword"]);
	assert.deepEqual(basesFor(idx, {requires: [{type: "M"}, {name: "Rope"}]}, "2024").map(x => x.name), ["Longsword", "Rope"]);
	assert.deepEqual(basesFor(idx, {}, "2024"), []);
});

test("a magic form can name a field inside a field of the item", () => {
	const guns = {...idx, baseitems: mapOf([{name: "Loud Bow", source: "TST", customProperties: {loud: true}}, {name: "Quiet Bow", source: "TST"}])};
	for (const ruleset of ["2014", "2024"]) {
		assert.deepEqual(basesFor(guns, {requires: [{customProperties: {loud: true}}]}, ruleset).map(x => x.name), ["Loud Bow"]);
	}
});
