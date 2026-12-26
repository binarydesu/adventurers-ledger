// The texts of an NPC: entries of a stat block as lines for a text field, and back.
import {test} from "node:test";
import assert from "node:assert/strict";
import {entriesToText, textToEntries} from "../../shared/npc-text.js";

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
