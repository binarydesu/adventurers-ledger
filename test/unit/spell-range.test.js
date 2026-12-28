// The range of a spell in the list, in the full entry (also on the spell card), in the box "Actions" and in the PDFs.
import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {createServer} from "vite";
import {spellRange as printed} from "../../shared/sheet-pdf.js";

let vite, format, list;
before(async () => {
	const root = path.resolve(import.meta.dirname, "../../client");
	vite = await createServer({root, configFile: path.join(root, "vite.config.js"), server: {middlewareMode: true, watch: null, hmr: false, ws: false}, optimizeDeps: {noDiscovery: true, include: []}, appType: "custom", logLevel: "error"});
	format = await vite.ssrLoadModule("/src/lib/format.js");
	list = await vite.ssrLoadModule("/src/components/FilterList.jsx");
});
after(() => vite?.close());

const spell = (amount, type = "miles", shape = "point") => ({range: {type: shape, distance: {type, amount}}});

test("one foot is \"1 foot\", and one mile is \"1 mile\"", () => {
	for (const [amount, words] of [[1, "1 foot"], [60, "60 feet"]]) {
		assert.deepEqual([format.spellRange(spell(amount, "feet")), printed(spell(amount, "feet"))], [words, words]);
		assert.deepEqual([format.spellRangeShort(spell(amount, "feet")), list.spellRange(spell(amount, "feet"))], [`${amount} ft.`, `${amount} ft.`]);
	}
	for (const [amount, words] of [[1, "1 mile"], [5, "5 miles"]]) {
		assert.equal(format.spellRange(spell(amount)), words);
		assert.equal(printed(spell(amount)), words);
		assert.equal(format.spellRangeShort(spell(amount)), `${amount} mi.`);
		assert.equal(list.spellRange(spell(amount)), `${amount} mi.`);
	}
	assert.equal(format.spellRange(spell(1, "miles", "radius")), "Self (1-mile radius)");
});
