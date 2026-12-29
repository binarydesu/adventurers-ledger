// The range of a spell in the list, in the full entry (also on the spell card), in the box "Actions" and in the PDFs.
import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {createServer} from "vite";
import {spellDuration, spellRange as printed, spellRangeShort} from "../../shared/spell-text.js";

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
	assert.deepEqual([printed(spell(15, "feet", "cone")), spellRangeShort(spell(15, "feet", "cone")), spellRangeShort(spell(1, "miles", "radius"))], ["Self (15-foot cone)", "Self, 15 ft. cone", "Self, 1 mi. radius"]);
});

test("a broken range or duration gives no words", () => {
	for (const range of [undefined, null, 5, "x", [], {}, {type: "point"}, {type: "point", distance: null}, {type: "point", distance: {type: "constructor"}}]) assert.equal(printed({range}), "");
	for (const duration of [undefined, 5, {}, [null, 5, {}]]) assert.equal(spellDuration({duration}), "");
	assert.equal(spellDuration({duration: [{type: "timed", concentration: true, duration: {type: "minute", amount: 10, upTo: true}}, {type: "permanent", ends: ["trigger"]}]}), "Concentration, up to 10 minutes or Until dispelled or triggered");
});

test("the material of a spell: a text, a text with a price, or no text", () => {
	const of = m => [format.spellMaterial({components: {m}}), format.spellComponents({components: {v: true, m}})];
	assert.deepEqual(of("a test token"), ["a test token", "V, M (a test token)"]);
	assert.deepEqual(of({text: "{@item dust|tst} worth 25 GP", cost: 2500}), ["dust worth 25 GP", "V, M (dust worth 25 GP)"]);
	assert.deepEqual([of(true), of({}), of({text: 5})], [["", "V, M"], ["", "V, M"], ["", "V, M"]]);
	assert.equal(format.spellMaterial({}), "");
});
