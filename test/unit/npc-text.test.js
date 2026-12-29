// The texts of an NPC: entries of a stat block as lines for a text field, and back.
import {test} from "node:test";
import assert from "node:assert/strict";
import {entriesToText, insertSpell, spellTag, textToEntries} from "../../shared/npc/npc-text.js";

const both = entries => {
	const {text, links} = entriesToText(entries);
	return {text, back: textToEntries(text, links)};
};

test("tags are words in brackets, and keep their tag", () => {
	const entries = ["{@atk mw} {@hit 4} to hit. {@h}5 ({@damage 1d6 + 2}) fire damage, and it knows {@spell test bolt|TST|the bolt}.", "It is {@condition prone}."];
	const {text, back} = both(entries);
	assert.equal(text, "[Melee Weapon Attack:] [+4] to hit. [Hit:] 5 ([1d6 + 2]) fire damage, and it knows [the bolt].\nIt is [prone].");
	assert.deepEqual(back, entries);
});

test("two tags with one text keep their order, and a word that is gone takes its tag along", () => {
	const {text, links} = entriesToText(["{@spell bolt|AAA} or {@spell bolt|BBB}, then {@condition prone}"]);
	assert.equal(text, "[bolt] or [bolt], then [prone]");
	assert.deepEqual(textToEntries("[bolt] or [bolt]. New [bolt]", links), ["{@spell bolt|AAA} or {@spell bolt|BBB}. New {@spell bolt|BBB}"]);
});

test("lists, names and tables become lines", () => {
	const {text, back} = both([
		"Roll:",
		{type: "list", items: ["One", {type: "item", name: "Two", entries: ["is {@dice 1d4}", "and more"]}]},
		{type: "table", caption: "Fate", colLabels: ["d4", "What"], rows: [["1", "{@condition prone}"], [{type: "cell", entry: "2"}, "x | y"]]},
		{type: "entries", name: "Really?", entries: ["Yes"]},
	]);
	assert.equal(text, "Roll:\n- One\n- [Two.] is [1d4] and more\n[Fate]\n| d4 | What |\n| 1 | [prone] |\n| 2 | x / y |\n[Really?] Yes");
	assert.deepEqual(back, [
		"Roll:",
		{type: "list", items: ["One", "{@b Two.} is {@dice 1d4} and more"]},
		"{@b Fate}",
		{type: "table", colLabels: ["d4", "What"], rows: [["1", "{@condition prone}"], ["2", "x / y"]]},
		"{@b Really?} Yes",
	]);
});

test("dice, a bonus and a DC in brackets can be rolled. Other brackets stay a text", () => {
	assert.deepEqual(textToEntries("[+5] and [-1], [DC 14], [2d6 + 3], [the maximum], [7], [", []), ["{@hit 5} and {@hit -1}, {@dc 14}, {@damage 2d6 + 3}, [the maximum], [7], ["]);
	assert.deepEqual(textToEntries("\n  \n"), []);
	assert.deepEqual(entriesToText(undefined), {text: "", links: []});
	assert.equal(entriesToText(["{@h}5 {@", "{@unknownTag}"]).text, "[Hit:] 5 {@\n[unknownTag]");
});

test("a spell comes to the place of the cursor as a link, and the DM can read and delete it", () => {
	const bolt = {name: "Bolt", source: "TST"};
	const at = text => ({from: text.indexOf("_"), text: text.replace("_", "")});
	const put = (marked, links = [], spell = bolt) => {
		const {from, text} = at(marked);
		const made = insertSpell({text, links}, {from}, spell);
		return [`${made.text.slice(0, made.at)}_${made.text.slice(made.at)}`, textToEntries(made.text, made.links)];
	};
	assert.deepEqual(put("_"), ["[Bolt]_", ["{@spell Bolt|TST}"]]);
	assert.deepEqual(put("He casts _."), ["He casts [Bolt]_.", ["He casts {@spell Bolt|TST}."]]);
	assert.deepEqual(put("casts_at will (_)".replace("_", " ").replace("_)", "_) x")), ["casts at will ([Bolt]_) x", ["casts at will ({@spell Bolt|TST}) x"]]);
	assert.deepEqual(put("One\n- two_three"), ["One\n- two [Bolt]_ three", ["One", {type: "list", items: ["two {@spell Bolt|TST} three"]}]]);
	assert.deepEqual(put("[2d_6] fire"), ["[2d6] [Bolt]_ fire", ["{@damage 2d6} {@spell Bolt|TST} fire"]], "not into other brackets");
	const made = insertSpell({text: "casts bolt twice", links: []}, {from: 6, to: 10}, bolt);
	assert.deepEqual([made.text, made.at], ["casts [Bolt] twice", 12], "the marked text goes away");
	assert.deepEqual(textToEntries(made.text.replace("[Bolt] ", ""), made.links), ["casts twice"]);
});

test("a spell of two books: each text keeps its own link", () => {
	const {text, links} = entriesToText(["{@spell bolt|AAA}, {@spell bolt|BBB} and {@condition prone}"]);
	const insert = (state, from, source, to) => insertSpell(state, {from, to}, {name: "bolt", source});
	const books = ({text: now, links: l}) => [...textToEntries(now, l)[0].matchAll(/bolt\|(\w+)/g)].map(m => m[1]).join();
	assert.equal(books(insert({text, links}, 0, "NEW")), "NEW,AAA,BBB");
	assert.equal(books(insert({text, links}, text.indexOf(",") + 2, "NEW")), "AAA,NEW,BBB");
	assert.equal(books(insert({text, links}, text.length, "NEW")), "AAA,BBB,NEW");
	assert.equal(books(insert({text, links}, 0, "NEW", 6)), "NEW,BBB", "in the place of the first one");
	assert.equal(books(insert(insert({text, links}, text.length, "NEW"), 0, "TOP")), "TOP,AAA,BBB,NEW");
	assert.match(textToEntries(insert({text, links}, 0, "NEW").text, links)[0], /\{@condition prone\}/);
});

test("a name that a tag cannot hold stays a plain text", () => {
	assert.deepEqual([{name: "A|B", source: "HB"}, {name: "A {b}", source: "HB"}, {name: "A #1", source: "HB"}, {name: "Bolt's [old]/New", source: "HB"}].map(spellTag), [null, null, null, "{@spell Bolt's [old]/New|HB}"]);
	const plain = insertSpell({text: "", links: []}, {from: 0}, {name: "A|B", source: "HB"});
	assert.deepEqual(textToEntries(plain.text, plain.links), ["A|B"]);
	const odd = insertSpell({text: "", links: []}, {from: 0}, {name: "Bolt's [old]/New", source: "HB"});
	assert.deepEqual([odd.text, textToEntries(odd.text, odd.links)], ["[Bolt's old/New]", ["{@spell Bolt's [old]/New|HB}"]]);
});
