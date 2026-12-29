// Builds a small synthetic PDF form for the tests of shared/pdf/pdf-form.js. It has two pages and these fields:
// "name" (one line, centred, at most 20 characters), "notes" (many lines), "Check Box1" (a check box) and
// "group.child" (a widget below a parent field, on page 2, in an indirect annotation list).
// With `compressed: true` the objects sit in an object stream and the file has an xref stream with a PNG
// predictor, as most current PDF tools write it.
import {deflateSync} from "node:zlib";

const PLAIN = {
	1: "<< /Type /Catalog /Pages 2 0 R /AcroForm 3 0 R >>",
	2: "<< /Type /Pages /Kids [4 0 R 5 0 R] /Count 2 >>",
	3: "<< /Fields [6 0 R 7 0 R 8 0 R 9 0 R] /NeedAppearances true /DA (/Helv 0 Tf 0 g) >>",
	4: "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Annots [6 0 R 7 0 R 8 0 R] >>",
	5: "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Annots 12 0 R >>",
	6: "<< /Type /Annot /Subtype /Widget /FT /Tx /T (name) /Rect [10 700 210 720] /Q 1 /MaxLen 20 >>",
	7: "<< /Type /Annot /Subtype /Widget /FT /Tx /Ff 4096 /T (notes) /Rect [10 500 210 600] >>",
	8: "<< /Type /Annot /Subtype /Widget /FT /Btn /T (Check Box1) /Rect [10 480 20 490] /AP << /N << /Yes 11 0 R /Off 11 0 R >> >> /V /Off /AS /Off >>",
	9: "<< /FT /Tx /T (group) /Kids [10 0 R] >>",
	10: "<< /Type /Annot /Subtype /Widget /T (child) /Parent 9 0 R /Rect [300 700 400 720] >>",
	12: "[10 0 R]",
};
const EMPTY_FORM = "<< /Type /XObject /Subtype /Form /BBox [0 0 10 10] /Length 0 >>\nstream\n\nendstream";

const latin1 = str => Uint8Array.from(str, ch => ch.charCodeAt(0) & 255);
const binary = bytes => Array.from(bytes, b => String.fromCharCode(b)).join("");

/**
 * A form with the given widgets, for the tests of the official sheet export. `fields` is a list of
 * {name, type: "text"|"check", page, rect: [left, bottom, right, top], multiline}. The pages are empty.
 */
export function makeFieldsPdf (fields, pageCount = 2) {
	const objects = new Map([[11, EMPTY_FORM]]);
	const annots = Array.from({length: pageCount}, () => []);
	let next = 20;
	for (const f of fields) {
		const num = next++;
		annots[f.page].push(`${num} 0 R`);
		const kind = f.type === "check" ? "/FT /Btn /AP << /N << /Yes 11 0 R /Off 11 0 R >> >> /V /Off /AS /Off" : `/FT /Tx${f.multiline ? " /Ff 4096" : ""}`;
		objects.set(num, `<< /Type /Annot /Subtype /Widget ${kind} /T (${f.name}) /Rect [${f.rect.join(" ")}] >>`);
	}
	objects.set(1, "<< /Type /Catalog /Pages 2 0 R /AcroForm 3 0 R >>");
	objects.set(2, `<< /Type /Pages /Kids [${annots.map((_, i) => `${4 + i} 0 R`).join(" ")}] /Count ${pageCount} >>`);
	objects.set(3, `<< /Fields [${annots.flat().join(" ")}] /DA (/Helv 0 Tf 0 g) >>`);
	annots.forEach((list, i) => objects.set(4 + i, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [${list.join(" ")}] >>`));
	let out = "%PDF-1.6\n";
	const offsets = new Map();
	for (const [num, body] of objects) {
		offsets.set(num, out.length);
		out += `${num} 0 obj\n${body}\nendobj\n`;
	}
	const xrefAt = out.length;
	out += `xref\n0 ${next}\n0000000000 65535 f \n`;
	for (let n = 1; n < next; ++n) out += offsets.has(n) ? `${String(offsets.get(n)).padStart(10, "0")} 00000 n \n` : "0000000000 00000 f \n";
	out += `trailer\n<< /Size ${next} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
	return latin1(out);
}

/** `overrides` replaces the source of single objects, to build broken or hostile files. */
export function makeFormPdf ({compressed = false, overrides = {}, trailerExtra = ""} = {}) {
	const plain = {...PLAIN, ...overrides};
	let out = "%PDF-1.6\n";
	const offsets = new Map();
	const add = (num, body) => {
		offsets.set(num, out.length);
		out += `${num} 0 obj\n${body}\nendobj\n`;
	};
	add(11, EMPTY_FORM);
	if (!compressed) {
		for (const [num, body] of Object.entries(plain)) add(Number(num), body);
		const size = 13;
		const xrefAt = out.length;
		out += `xref\n0 ${size}\n0000000000 65535 f \n`;
		for (let n = 1; n < size; ++n) out += offsets.has(n) ? `${String(offsets.get(n)).padStart(10, "0")} 00000 n \n` : "0000000000 00000 f \n";
		out += `trailer\n<< /Size ${size} /Root 1 0 R ${trailerExtra} >>\nstartxref\n${xrefAt}\n%%EOF\n`;
		return latin1(out);
	}
	const numbers = Object.keys(plain).map(Number);
	let header = "";
	let bodies = "";
	for (const num of numbers) {
		header += `${num} ${bodies.length} `;
		bodies += `${plain[num]}\n`;
	}
	const packed = binary(deflateSync(latin1(header + bodies)));
	add(13, `<< /Type /ObjStm /N ${numbers.length} /First ${header.length} /Filter /FlateDecode /Length ${packed.length} >>\nstream\n${packed}\nendstream`);
	// The xref stream: rows of 5 bytes (type, 3 bytes offset or stream number, 1 byte index) with the PNG "Up" predictor.
	const size = 15;
	const xrefAt = out.length;
	offsets.set(14, xrefAt);
	const rows = [];
	for (let n = 0; n < size; ++n) {
		const inStream = numbers.indexOf(n);
		const [type, second, third] = offsets.has(n) ? [1, offsets.get(n), 0] : inStream >= 0 ? [2, 13, inStream] : [0, 0, 0];
		rows.push([type, (second >> 16) & 255, (second >> 8) & 255, second & 255, third]);
	}
	const predicted = [];
	rows.forEach((row, i) => {
		predicted.push(2, ...row.map((b, c) => (b - (i ? rows[i - 1][c] : 0)) & 255));
	});
	const xref = binary(deflateSync(Uint8Array.from(predicted)));
	out += `14 0 obj\n<< /Type /XRef /Size ${size} /Root 1 0 R ${trailerExtra} /W [1 3 1] /Filter /FlateDecode /DecodeParms << /Predictor 12 /Columns 5 >> /Length ${xref.length} >>\nstream\n${xref}\nendstream\nendobj\n`;
	out += `startxref\n${xrefAt}\n%%EOF\n`;
	return latin1(out);
}
