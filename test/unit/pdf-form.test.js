import test from "node:test";
import assert from "node:assert/strict";
import {openPdf} from "../../shared/pdf/pdf-file.js";
import {readPdfForm, fillPdfForm} from "../../shared/pdf/pdf-form.js";
import {makeFormPdf} from "../fixtures/make-form-pdf.mjs";

const byName = form => new Map(form.fields.map(f => [f.name, f]));

/** The drawing commands of the appearance of a filled field. */
async function appearanceOf (bytes, name) {
	const field = byName(await readPdfForm(bytes)).get(name);
	const pdf = await openPdf(bytes);
	const widget = pdf.get(field.widget).value;
	const ref = pdf.resolve(widget.get("AP")).get("N");
	return pdf.decode(ref.num);
}

/** The stored value of a field as text: a name for a check box, the string for a text field. */
async function valueOf (bytes, name) {
	const field = byName(await readPdfForm(bytes)).get(name);
	return field.value;
}

for (const compressed of [false, true]) {
	const kind = compressed ? "object streams and an xref stream" : "a classic xref table";

	test(`readPdfForm lists the fields with page, box and type (${kind})`, async () => {
		const form = await readPdfForm(makeFormPdf({compressed}));
		assert.equal(form.pageCount, 2);
		const f = byName(form);
		assert.deepEqual([...f.keys()].sort(), ["Check Box1", "group.child", "name", "notes"]);
		assert.deepEqual({type: f.get("name").type, page: f.get("name").page, rect: f.get("name").rect, align: f.get("name").align, maxLen: f.get("name").maxLen, multiline: f.get("name").multiline}, {type: "text", page: 0, rect: [10, 700, 210, 720], align: 1, maxLen: 20, multiline: false});
		assert.equal(f.get("notes").multiline, true);
		assert.deepEqual({type: f.get("Check Box1").type, onValue: f.get("Check Box1").onValue, value: f.get("Check Box1").value}, {type: "check", onValue: "Yes", value: "Off"});
		assert.deepEqual({type: f.get("group.child").type, page: f.get("group.child").page}, {type: "text", page: 1});
	});

	test(`fillPdfForm appends an update that reads back (${kind})`, async () => {
		const original = makeFormPdf({compressed});
		const filled = await fillPdfForm(original, {name: "Vala", notes: "first line\nsecond line", "Check Box1": true, "group.child": "Grüße – ok", missing: "x"});
		assert.deepEqual([...filled.bytes.slice(0, original.length)], [...original], "the template bytes stay as they are");
		assert.deepEqual(filled.unknown, ["missing"]);
		assert.equal(await valueOf(filled.bytes, "name"), "Vala");
		assert.equal(await valueOf(filled.bytes, "notes"), "first line\nsecond line");
		assert.equal(await valueOf(filled.bytes, "Check Box1"), "Yes");
		assert.equal(await valueOf(filled.bytes, "group.child"), "Grüße – ok");
		assert.match(await appearanceOf(filled.bytes, "name"), /BT .*Tf.*\(Vala\) Tj.*ET/s);
		const notes = await appearanceOf(filled.bytes, "notes");
		assert.match(notes, /\(first line\) Tj/);
		assert.match(notes, /\(second line\) Tj/);
		const pdf = await openPdf(filled.bytes);
		const box = pdf.get(byName(await readPdfForm(filled.bytes)).get("Check Box1").widget).value;
		assert.equal(box.get("AS").name, "Yes");
		const form = pdf.resolve(pdf.resolve(pdf.trailer.get("Root")).get("AcroForm"));
		assert.notEqual(form.get("NeedAppearances"), true, "viewers use the appearances of the update");
		// A second fill of the filled file works too.
		const again = await fillPdfForm(filled.bytes, {name: "Mira", "Check Box1": false});
		assert.equal(await valueOf(again.bytes, "name"), "Mira");
		assert.equal(await valueOf(again.bytes, "Check Box1"), "Off");
	});
}

test("fillPdfForm keeps hostile text inside its string", async () => {
	const hostile = "a) Tj ET Q /X Do (b\\";
	const filled = await fillPdfForm(makeFormPdf(), {notes: hostile});
	const drawn = await appearanceOf(filled.bytes, "notes");
	assert.ok(!drawn.includes("/X Do"), drawn);
	// Brackets in the text are escaped, so only the one real string end is followed by the "show text" command.
	assert.equal(drawn.match(/\) Tj/g).length, 1);
	assert.equal(drawn.match(/[()]/g).length, 2);
	assert.equal(await valueOf(filled.bytes, "notes"), hostile);
});

test("fillPdfForm keeps long text inside the box and cuts at the maximum length", async () => {
	const filled = await fillPdfForm(makeFormPdf(), {name: "N".repeat(300), notes: "word ".repeat(2000)});
	assert.equal(await valueOf(filled.bytes, "name"), "N".repeat(20));
	const notes = await appearanceOf(filled.bytes, "notes");
	const size = Number(/\/Helv ([\d.]+) Tf/.exec(notes)[1]);
	const lines = notes.match(/ Tj/g).length;
	assert.ok(size >= 5 && lines * size * 1.2 <= 100, `${lines} lines at ${size} pt do not fit 100 pt`);
});

test("a value can set the size and the alignment of one field", async () => {
	const filled = await fillPdfForm(makeFormPdf(), {name: {text: "18", maxSize: 16, align: 0}});
	const drawn = await appearanceOf(filled.bytes, "name");
	assert.match(drawn, /\/Helv 14(\.\d+)? Tf|\/Helv 16 Tf/);
	assert.match(drawn, /2 [\d.]+ Td \(18\) Tj/);
});

test("readPdfForm rejects files that it cannot read", async () => {
	await assert.rejects(readPdfForm(new TextEncoder().encode("hello")), /not a PDF/i);
	await assert.rejects(readPdfForm(new Uint8Array(0)), /not a PDF/i);
	await assert.rejects(readPdfForm(makeFormPdf({trailerExtra: "/Encrypt 11 0 R"})), /encrypted/i);
	const cut = makeFormPdf({compressed: true});
	await assert.rejects(readPdfForm(cut.slice(0, cut.length - 120)));
});

test("loops and deep nesting in a hostile file end, they do not hang", async () => {
	const loopPages = await readPdfForm(makeFormPdf({overrides: {2: "<< /Type /Pages /Kids [2 0 R 4 0 R] /Count 2 >>"}}));
	assert.equal(loopPages.pageCount, 1);
	const loopParents = await readPdfForm(makeFormPdf({overrides: {9: "<< /FT /Tx /T (group) /Parent 10 0 R >>"}}));
	assert.ok(loopParents.fields.length >= 3);
	await assert.rejects(readPdfForm(makeFormPdf({overrides: {1: `${"[".repeat(5000)}${"]".repeat(5000)}`}})));
});
