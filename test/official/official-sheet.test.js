// The PDF export against the real character sheet of the publisher. This test needs the network, so it is not a part of
// `npm test`. The sheet stays in memory. The repository must never contain it.
//   npm run test:sheet
//   SHEET_PDF=/path/to/sheet.pdf npm run test:sheet   (a local copy, without the network)
import {test, before} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {fighter, wizard} from "../helpers/sheet-characters.mjs";
import {safeFetch} from "../../server/data/net-guard.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {readPdfForm} from "../../shared/pdf/pdf-form.js";
import {sheetProblems} from "../../shared/pdf/sheet-fields.js";
import {OFFICIAL_SHEET_URL, officialSheetValues, fillOfficialSheet} from "../../shared/pdf/sheet-template.js";
import {t} from "../../client/src/i18n/index.js";

let idx;
let template;
let form;
before(async () => {
	({idx} = await fixtureIndex());
	if (process.env.SHEET_PDF) template = new Uint8Array(await fs.readFile(process.env.SHEET_PDF));
	else {
		const res = await safeFetch(OFFICIAL_SHEET_URL, {maxBytes: 25e6, timeoutMs: 45_000});
		assert.equal(res.status, 200, `the download answers with ${res.status}. Did the address of the sheet change?`);
		template = new Uint8Array(res.buf);
	}
	assert.equal(Buffer.from(template.subarray(0, 5)).toString("latin1"), "%PDF-", "the download is no PDF");
	form = await readPdfForm(template);
});

test("the official sheet has every field that the export fills", () => {
	assert.deepEqual(sheetProblems(form), []);
});

for (const [name, make] of [["a fighter", fighter], ["a wizard", wizard]]) {
	test(`the official sheet can be filled with ${name}`, async () => {
		const char = make();
		const result = evaluate(char, idx);
		const {values} = officialSheetValues({char, result, idx, t, form});
		const {bytes} = await fillOfficialSheet({template, char, result, idx, t});
		assert.ok(Buffer.from(bytes.subarray(0, template.length)).equals(Buffer.from(template)), "the export only adds to the sheet");
		const filled = await readPdfForm(bytes);
		assert.equal(filled.pageCount, form.pageCount);
		assert.equal(filled.fields.length, form.fields.length);
		const have = new Map(filled.fields.map(f => [f.name, f]));
		let texts = 0;
		for (const [field, value] of Object.entries(values)) {
			const got = have.get(field)?.value;
			if (typeof value === "boolean") {
				assert.equal(got && got !== "Off" ? true : false, value, `the box ${field}`);
				continue;
			}
			const want = String((typeof value === "object" ? value?.text : value) ?? "");
			assert.equal(got ?? "", want, `the field ${field}`);
			if (want) texts++;
		}
		assert.ok(texts > 60, `only ${texts} fields have a text`);
		if (process.env.SHEET_OUT) await fs.writeFile(`${process.env.SHEET_OUT}/${char.name}.pdf`, bytes);
	});
}
