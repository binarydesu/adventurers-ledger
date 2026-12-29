// The features on the PDF of the app: also those that only the text of another feature names.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {fighter} from "../helpers/sheet-characters.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {buildSheetPdf, SHEET_LIMITS} from "../../shared/pdf/sheet-pdf.js";
import {t} from "../../client/src/i18n/index.js";

test("a feature that another one names has its own text, to the right of the others", async () => {
	const {idx} = await fixtureIndex();
	const char = fighter();
	const result = evaluate(char, idx);
	const pdf = features => Buffer.from(buildSheetPdf({char, idx, t, result: {...result, features}})).toString("latin1");
	const origin = {type: "class", name: "Oak", level: 3};
	const text = pdf([
		{name: "Oakpath", source: "HB", origin, entries: ["The start.", {type: "refSubclassFeature", subclassFeature: "Roots|Fighter|TST|Oak|HB|3"}]},
		{name: "Roots", source: "HB", origin, entries: ["You stand firm."], hiddenInList: true},
		{name: "Crown", source: "HB", origin, entries: ["Leaves."]},
	]);
	const [first, roots, crown] = ["Oakpath", "Roots", "Crown"].map(name => Number(new RegExp(`([\\d.]+) [\\d.]+ T[dm][^\\n]*\\(${name}\\)`).exec(text.replace(/\n(?=\()/g, " "))?.[1]));
	assert.ok(roots > first && crown === first, `${[first, roots, crown]}`);
	assert.match(text, /\(You stand firm\.\)/);
	// The limits count for them too.
	const many = Array.from({length: SHEET_LIMITS.features + 5}, (_, i) => ({name: `Part ${i}`, source: "HB", origin, entries: [], hiddenInList: true}));
	assert.ok(pdf(many).includes(`(Part ${SHEET_LIMITS.features - 1})`) && !pdf(many).includes(`(Part ${SHEET_LIMITS.features})`));
});
