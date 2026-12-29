// The text of a spell on cards: nothing gets lost, whatever the size of a card.
import {test} from "node:test";
import assert from "node:assert/strict";
import {blocksText, pagesOf, runsOf, runsText, spellBlocks, splitCards} from "../../client/src/lib/spell-cards.js";
import {wordsOfEntries, wordsOfText} from "../helpers/spell-words.mjs";

const long = n => Array.from({length: n}, (_, i) => `word${i}`).join(" ");
/** Every kind of entry that a spell can have. Homebrew can have them in any order. */
const SPELL = {
	entries: [
		`First {@b bold {@i both} end} and {@damage 8d6} fire, {@dc 15}, {@chance 25}, {@spell Test Bolt|TST|the bolt}. ${long(60)}`,
		{type: "entries", name: "Named Part", entries: ["Its first text.", "Its second text.", {type: "entries", name: "Inner.", entries: ["Deep text."]}]},
		{type: "list", items: ["Item one", {type: "item", name: "Item two.", entry: "With a name"}, {type: "item", name: "Item three", entries: ["Part a", "Part b"]}, {type: "list", items: ["Nested item"]}]},
		{type: "list", style: "list-hang-notitle", items: [{type: "item", name: "Hanging", entries: ["Text of it"]}]},
		{type: "table", caption: "A Table", colLabels: ["d100", "What happens"], colStyles: ["col-2", "col-10"], rows: [[{type: "cell", roll: {min: 1, max: 5}}, long(8)], ["06", {type: "entries", name: "Cell", entries: ["with entries"]}], {type: "row", row: ["07", long(9)]}]},
		{type: "table", colLabelRows: [["Upper a", {type: "cellHeader", width: 2, entry: "Upper b"}], ["Lower a", "Lower b", "Lower c"]], rows: [["1", "2", "3"]]},
		{type: "inset", name: "Aside", entries: ["Boxed text."]},
		{type: "quote", entries: ["A saying."], by: "Somebody"},
		{type: "inline", entries: ["in ", "one ", "line"]},
		{type: "abilityGeneric", name: "Test Points", text: "your level"},
		{type: "unknown-kind", name: "New Kind", entries: ["New text"]},
		"x".repeat(90),
	],
	entriesHigherLevel: [{type: "entries", name: "Higher Levels", entries: [long(30)]}],
};
const words = blocks => wordsOfText(blocksText(blocks));
/** A card with room for so many letters. Each block costs a little more. */
const room = n => blocks => blocks.reduce((sum, b) => sum + blocksText([b]).length + 5, 0) <= n;
const counted = list => list.reduce((map, w) => map.set(w, (map.get(w) || 0) + 1), new Map());
/** The words that `cards` has less often than `blocks`. A repeated head of a table can only give more. The word that is cut counts as its letters. */
function lost (blocks, cards) {
	const have = counted(cards.flatMap(words));
	return [...counted(words(blocks))].filter(([w, n]) => !/^x+$/.test(w) && (have.get(w) || 0) < n).map(([w]) => w);
}
const xs = cards => cards.map(c => c.map(b => blocksText([b])).join("")).join("").match(/x{5,}/g).join("").length;

test("the blocks of a spell have every word of its entries, in their order", () => {
	const all = wordsOfEntries([SPELL.entries, SPELL.entriesHigherLevel]);
	// A quote names its speaker at the end, and the dice stand as words.
	assert.deepEqual(words(spellBlocks(SPELL)), all);
	assert.ok(all.includes("Upper") && all.includes("Somebody") && all.includes("word59"));
});

test("tags become text with a style", () => {
	assert.deepEqual(runsOf("a {@b very {@i old}} oak"), [{text: "a ", style: ""}, {text: "very ", style: "b"}, {text: "old", style: "bi"}, {text: " oak", style: ""}]);
	assert.equal(runsText(runsOf("{@dice 2d6}, {@dc 15}, {@chance 40|||Yes|No}, {@hit 5}, {@condition prone|TST}, {@note see {@book chapter 1|TST|1}}")), "2d6, DC 15, 40 percent, +5, prone, see chapter 1");
	assert.equal(runsText(runsOf("an {@b open tag")), "an {@b open tag");
	assert.equal(runsText(runsOf("{@i ".repeat(500))).length > 0, true);
});

test("cards of any size have the whole text, and each card has room for its blocks", () => {
	const blocks = spellBlocks(SPELL);
	const texts = list => wordsOfText(blocksText(list.filter(b => b.type !== "table")));
	for (const size of [30, 45, 60, 80, 120, 200, 333, 500, 1000, 5000]) {
		const cards = splitCards(blocks, room(size));
		assert.deepEqual(lost(blocks, cards), [], `the text at ${size}`);
		assert.equal(xs(cards), 90, `the long word at ${size}`);
		assert.ok(cards.every(c => c.length), `no empty card at ${size}`);
		for (const c of cards) assert.ok(room(size)(c), `a card with too much text at ${size}: ${blocksText(c)}`);
		// A table that has room for its rows leaves the order of the text as it is.
		if (size >= 120) assert.deepEqual(texts(cards.flat()).filter(w => !/^x+$/.test(w)), texts(blocks).filter(w => !/^x+$/.test(w)), `the order at ${size}`);
	}
	assert.equal(splitCards(blocks, () => true).length, 1);
});

test("a table goes on with its head, and a heading is never the last thing on a card", () => {
	const table = {type: "table", caption: "Results", colLabels: ["d6", "Result"], rows: Array.from({length: 12}, (_, i) => [String(i + 1), `Result number ${i + 1}`])};
	const cards = splitCards(spellBlocks({entries: [long(5), table]}), room(100));
	assert.ok(cards.length > 2);
	for (const c of cards) {
		assert.notEqual(c.at(-1).type, "heading");
		for (const b of c) if (b.type === "table") assert.equal(runsText(b.head[1]), "Result");
	}
	assert.equal(cards.flat().flatMap(b => b.rows || []).length, 12);
});

test("a row that is higher than a card becomes text with the labels of its columns", () => {
	const cards = splitCards(spellBlocks({entries: [{type: "table", colLabels: ["Name", "Effect"], rows: [["Short", long(80)], ["Next", "small"]]}]}), room(120));
	assert.match(cards.map(blocksText).join(" "), /Name\. Short Effect\. word0/);
	for (let i = 0; i < 80; i++) assert.ok(cards.some(c => wordsOfText(blocksText(c)).includes(`word${i}`)));
});

test("bad data ends too: no entries, a very deep entry and a card without room", () => {
	assert.deepEqual(splitCards(spellBlocks({}), () => false), [[]]);
	let deep = "deep words";
	for (let i = 0; i < 40; i++) deep = {type: "entries", entries: [deep]};
	assert.match(blocksText(spellBlocks({entries: [deep]})), /deep words/);
	const cards = splitCards(spellBlocks(SPELL), () => false);
	assert.equal(cards.flat().filter(b => b.type !== "table").length > 100, true);
});

test("nine cards make a page", () => {
	assert.deepEqual(pagesOf(Array(9).fill(0)).map(p => p.length), [9]);
	assert.deepEqual(pagesOf(Array(20).fill(0)).map(p => p.length), [9, 9, 2]);
	assert.deepEqual(pagesOf([]), []);
});
