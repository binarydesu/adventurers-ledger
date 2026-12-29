// The text of the spell cards against a real 5etools copy: every spell keeps each of its words.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {blocksText, spellBlocks, splitCards} from "../../client/src/lib/spell-cards.js";
import {wordsOfEntries, wordsOfText} from "../helpers/spell-words.mjs";

const dir = process.env.FIVETOOLS_DIR;

test("the cards of every spell have all words of its entries", {skip: dir ? false : "FIVETOOLS_DIR is not set"}, async () => {
	const idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
	const room = blocks => blocks.reduce((sum, b) => sum + blocksText([b]).length + 30, 0) <= 1000;
	const wrong = [];
	for (const sp of idx.spells.values()) {
		const have = wordsOfText(splitCards(spellBlocks(sp), room).map(blocksText).join(" "));
		const left = new Map();
		for (const w of have) left.set(w, (left.get(w) || 0) + 1);
		const lost = wordsOfEntries([sp.entries, sp.entriesHigherLevel]).filter(w => {
			left.set(w, (left.get(w) || 0) - 1);
			return left.get(w) < 0;
		});
		if (lost.length) wrong.push(`${sp.name}|${sp.source}: ${lost.slice(0, 12).join(" ")}`);
	}
	assert.ok(idx.spells.size > 300);
	assert.deepEqual(wrong, []);
});
