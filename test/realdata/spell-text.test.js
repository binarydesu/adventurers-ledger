// The range and the duration of each spell of the 5etools data: the app and both PDF files say the same.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {buildSheetPdf} from "../../shared/pdf/sheet-pdf.js";
import {officialSheetValues} from "../../shared/pdf/sheet-template.js";
import {spellDuration, spellRange, spellRangeShort} from "../../shared/spell-text.js";

const dir = process.env.FIVETOOLS_DIR;
/** The texts of a PDF that `createPdf` made, without spaces, because a long text goes over several lines. */
const textsOf = bytes => [...Buffer.from(bytes).toString("latin1").matchAll(/\(((?:[^()\\]|\\\d{3})*)\) Tj/g)].map(m => m[1].replace(/\\(\d{3})/g, (_, n) => String.fromCharCode(parseInt(n, 8)))).join("").replace(/\s/g, "");

test("the range and the duration of a spell", {skip: dir ? false : "FIVETOOLS_DIR is not set"}, async () => {
	const idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
	const kinds = new Map(); // one spell for each kind of range and of duration
	for (const [key, sp] of idx.spells) {
		const words = [spellRange(sp), spellDuration(sp)];
		for (const text of words) assert.ok(text && !/undefined|null|\[object/.test(text), `${sp.name}: ${words.join(" | ")}`);
		const kind = words.map(text => text.replace(/\d+/g, "n")).join(" | ");
		if (!kinds.has(kind)) kinds.set(kind, key);
	}
	assert.ok(kinds.size > 40);
	const char = newCharacter({name: "All"});
	const keys = [...kinds.values()];
	const t = key => key;
	for (let at = 0; at < keys.length; at += 25) {
		const result = evaluate(char, idx);
		const part = keys.slice(at, at + 25);
		result.sheet.spellcasting.other = part.map(key => ({key, origin: {name: ""}}));
		const pdf = textsOf(buildSheetPdf({char, result, idx, t}));
		const official = Object.values(officialSheetValues({char, result, idx, t}).values).map(v => v?.text);
		for (const sp of part.map(key => idx.spells.get(key))) {
			for (const text of [spellRange(sp), spellDuration(sp)]) assert.ok(pdf.includes(text.replace(/\s/g, "")), `${sp.name}: ${text}`);
			assert.ok(official.includes(spellRangeShort(sp)), `${sp.name}: ${spellRangeShort(sp)}`);
		}
	}
});
