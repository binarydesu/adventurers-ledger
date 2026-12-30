import {test} from "node:test";
import assert from "node:assert/strict";
import {choiceGroup} from "../../client/src/lib/filter-logic.js";
import {withBookNames} from "../../client/src/lib/source-text.js";

const idx = {sourceById: new Map([
	["xphb", {abbreviation: "PHB'24", name: "Player's Handbook (2024)"}],
	["efa", {abbreviation: "EFA", name: "Eberron: Forge of the Artificer"}],
])};
const rows = ["XPHB", "EFA", "Loose"].map(source => ({values: {source}}));

test("the source filter shows the short names of the books, in their order, and keeps the ids as values", () => {
	const [group] = withBookNames(choiceGroup(rows, "source", "Source"), idx);
	assert.deepEqual(group.options, [
		{value: "EFA", label: "EFA", title: "Eberron: Forge of the Artificer"},
		{value: "Loose", label: "Loose", title: "Loose"},
		{value: "XPHB", label: "PHB'24", title: "Player's Handbook (2024)"},
	]);
});

test("other filter groups stay as they are", () => {
	const groups = choiceGroup([{values: {die: "d6"}}, {values: {die: "d8"}}], "die", "Hit die");
	assert.deepEqual(withBookNames(groups, idx), groups);
});
