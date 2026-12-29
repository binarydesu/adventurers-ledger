// Reads and fills the form fields of an existing PDF, for example a character sheet template of the player.
// No dependencies, no DOM and no Node built-ins: it needs only `DecompressionStream`.
//
// Filling never rewrites the template. It appends an "incremental update" with the changed objects and a new
// cross-reference section. Each filled text field gets its own appearance stream, so that every viewer shows
// the same result.
//
// Safety: the template is untrusted input. All sizes, depths and counts have limits, every walk through
// references remembers where it was, and text goes into a content stream only through `pdfString`.
import {winAnsi, wrap, measure, pdfString} from "./pdf.js";
import {openPdf} from "./pdf-file.js";
import {FORM_LIMITS, PdfName, PdfRef, decodeText, encodeText, fail} from "./pdf-syntax.js";
import {PdfUpdate} from "./pdf-update.js";

export {FORM_LIMITS};

const MULTILINE = 1 << 12;
const RADIO = 1 << 15;
const PUSHBUTTON = 1 << 16;

// ----- Form fields -----

function pageRefs (pdf) {
	const root = pdf.resolve(pdf.trailer.get("Root"));
	if (!(root instanceof Map)) fail("PDF is damaged: no document root");
	const pages = [];
	const seen = new Set();
	const walk = (node, depth) => {
		if (node instanceof PdfRef) {
			if (seen.has(node.num)) return;
			seen.add(node.num);
		}
		const dict = pdf.resolve(node);
		if (!(dict instanceof Map) || depth > FORM_LIMITS.depth || pages.length >= FORM_LIMITS.pages) return;
		const kids = pdf.resolve(dict.get("Kids"));
		if (Array.isArray(kids)) for (const kid of kids) walk(kid, depth + 1);
		else pages.push(dict);
	};
	walk(root.get("Pages"), 0);
	return {root, pages};
}

/** The widget, its parents and the object number of each, from the widget upwards. */
function chainOf (pdf, ref) {
	const chain = [];
	const seen = new Set();
	while (ref instanceof PdfRef && !seen.has(ref.num) && chain.length < 16) {
		seen.add(ref.num);
		const dict = pdf.resolve(ref);
		if (!(dict instanceof Map)) break;
		chain.push({num: ref.num, dict});
		ref = dict.get("Parent");
	}
	return chain;
}

function typeOf (kind, flags) {
	if (kind === "Tx") return "text";
	if (kind !== "Btn" || flags & PUSHBUTTON) return "other";
	return flags & RADIO ? "radio" : "check";
}

/** The name of the state in which a box has its mark. */
function onValueOf (pdf, widget) {
	const states = pdf.resolve(pdf.resolve(widget.get("AP"))?.get?.("N"));
	const names = states instanceof Map ? [...states.keys()] : [];
	return names.find(name => name !== "Off") || "Yes";
}

/** The field of a widget, or null for an annotation that is no field. */
function fieldOf (pdf, form, ref) {
	const chain = chainOf(pdf, ref);
	const widget = chain[0];
	if (widget?.dict.get("Subtype")?.name !== "Widget") return null;
	const inherited = key => pdf.resolve(chain.find(c => c.dict.has(key))?.dict.get(key));
	const named = chain.filter(c => c.dict.has("T"));
	if (!named.length) return null;
	const name = named.map(c => decodeText(pdf.resolve(c.dict.get("T")))).reverse().join(".");
	const kind = inherited("FT")?.name;
	const flags = inherited("Ff") || 0;
	const type = typeOf(kind, flags);
	const box = pdf.resolve(widget.dict.get("Rect"));
	if (!Array.isArray(box) || box.length !== 4) return null;
	const [a, b, c, d] = box.map(x => Number(pdf.resolve(x)) || 0);
	const onValue = onValueOf(pdf, widget.dict);
	const align = inherited("Q") ?? pdf.resolve(form?.get?.("Q")) ?? 0;
	return {
		name,
		type,
		rect: [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)],
		multiline: type === "text" && !!(flags & MULTILINE),
		maxLen: inherited("MaxLen") || null,
		align: align === 1 || align === 2 ? align : 0,
		onValue: type === "check" || type === "radio" ? onValue : null,
		value: decodeText(inherited("V")),
		widget: widget.num,
		field: named[0].num,
	};
}

function fieldsOf (pdf) {
	const {root, pages} = pageRefs(pdf);
	const form = pdf.resolve(root.get("AcroForm"));
	const fields = [];
	pages.forEach((page, pageIndex) => {
		const annots = pdf.resolve(page.get("Annots"));
		if (!Array.isArray(annots)) return;
		for (const ref of annots) {
			if (fields.length >= FORM_LIMITS.fields) return;
			const field = fieldOf(pdf, form, ref);
			if (field) fields.push({...field, page: pageIndex});
		}
	});
	return {root, form, fields, pageCount: pages.length};
}

/** The form fields of a PDF in page order. `rect` is [left, bottom, right, top] in points. */
export async function readPdfForm (bytes) {
	const {fields, pageCount} = fieldsOf(await openPdf(bytes));
	return {pageCount, fields};
}

// ----- Filling -----

const PAD = 2;
const num = v => String(Math.round(v * 100) / 100);

/** The start of a line that has room, with "…" at its end. */
function shorten (line, size, room) {
	let start = line;
	while (start && measure(`${start}…`, "regular", size) > room) start = start.slice(0, -1);
	return `${start}…`;
}

/** The lines of a box with several lines. The font gets smaller until all fit. Then the rest falls away. */
function fitBlock (text, room, height, maxSize) {
	let size = Math.max(5, Math.min(maxSize || 9, 24));
	let lines = wrap(text, "regular", size, room);
	while (lines.length * size * 1.2 > height - PAD * 2 && size > 5) {
		size = Math.max(5, size - 0.5);
		lines = wrap(text, "regular", size, room);
	}
	const fit = Math.max(1, Math.floor((height - PAD * 2) / (size * 1.2)));
	if (lines.length > fit) lines = [...lines.slice(0, fit - 1), shorten(lines[fit - 1], size, room)];
	return {size, lines};
}

/** The one line of a box, in the same way. */
function fitLine (text, room, height, maxSize) {
	const line = text.replace(/\n/g, " ");
	let size = Math.max(4, Math.min(maxSize || 12, (height - 2) * 0.8));
	while (size > 4 && measure(line, "regular", size) > room) size = Math.max(4, size - 0.5);
	return {size, lines: [measure(line, "regular", size) > room ? shorten(line, size, room) : line]};
}

/** The left end of a line. `align` is 1 for the middle, 2 for the right side, and all else is the left side. */
function lineStart (line, size, width, align) {
	const free = width - measure(line, "regular", size);
	if (align === 1) return Math.max(PAD, free / 2);
	return align === 2 ? Math.max(PAD, free - PAD) : PAD;
}

/** The drawing commands for the text of one field, in the coordinates of its box. */
function drawText (text, width, height, {multiline, align, maxSize}) {
	const room = Math.max(1, width - PAD * 2);
	const {size, lines} = (multiline ? fitBlock : fitLine)(text, room, height, maxSize);
	const baseline = i => (multiline ? height - PAD - size * 0.85 - i * size * 1.2 : Math.max(1, (height - size * 0.72) / 2));
	const out = [`/Tx BMC q 0 0 ${num(width)} ${num(height)} re W n 0 g`];
	lines.forEach((line, i) => {
		if (!line) return;
		out.push(`BT /Helv ${num(size)} Tf ${num(lineStart(line, size, width, align))} ${num(baseline(i))} Td ${pdfString(line)} Tj ET`);
	});
	out.push("Q EMC");
	return out.join("\n");
}

function fillCheckBox (update, field, isOn) {
	const state = new PdfName(isOn ? field.onValue : "Off");
	update.edit(field.field).set("V", state);
	update.edit(field.widget).set("AS", state);
}

/** `given` is a string or `{text, maxSize, align, multiline}`. `font` is the number of the font object. */
function fillTextField (update, field, given, font) {
	const options = typeof given === "object" ? given : {text: given};
	let text = String(options.text ?? "").replace(/\r\n?/g, "\n").slice(0, FORM_LIMITS.textLength);
	if (field.maxLen) text = text.slice(0, field.maxLen);
	update.edit(field.field).set("V", encodeText(text));
	const [left, bottom, right, top] = field.rect;
	const [width, height] = [right - left, top - bottom];
	const content = drawText(winAnsi(text, FORM_LIMITS.textLength, true), width, height, {
		multiline: options.multiline ?? field.multiline,
		align: options.align ?? field.align,
		maxSize: options.maxSize,
	});
	const box = `/BBox [0 0 ${num(width)} ${num(height)}]`;
	const resources = `/Resources << /Font << /Helv ${font} 0 R >> >>`;
	const dict = `<< /Type /XObject /Subtype /Form ${box} ${resources} /Length ${content.length} >>`;
	const appearance = update.add(`${dict}\nstream\n${content}\nendstream`);
	update.edit(field.widget).set("AP", new Map([["N", new PdfRef(appearance)]]));
}

/** Viewers must show the new appearances. An XFA part would replace the normal form, so it goes too. */
function showAppearances (update, {pdf, root, form}) {
	if (!form.has("NeedAppearances") && !form.has("XFA")) return;
	const formRef = root.get("AcroForm");
	const target = formRef instanceof PdfRef ? update.edit(formRef.num) : new Map(form);
	target.delete("NeedAppearances");
	target.delete("XFA");
	if (!(formRef instanceof PdfRef)) update.edit(pdf.trailer.get("Root").num).set("AcroForm", target);
}

/**
 * Fill fields of a PDF. `values` maps a field name to a string, to a boolean (check box) or to
 * `{text, maxSize, align, multiline}`. Returns the new file and the names that the template does not have.
 */
export async function fillPdfForm (bytes, values) {
	const pdf = await openPdf(bytes);
	const {root, form, fields} = fieldsOf(pdf);
	if (!(form instanceof Map)) fail("This PDF has no form fields");
	const wanted = new Map(values instanceof Map ? values : Object.entries(values || {}));
	const update = new PdfUpdate(pdf);
	const font = update.add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
	const used = new Set();
	for (const field of fields) {
		const given = wanted.get(field.name);
		if (given == null) continue;
		const isMark = typeof given === "boolean";
		if (field.type === "check" && isMark) fillCheckBox(update, field, given);
		else if (field.type === "text" && !isMark) fillTextField(update, field, given, font);
		else continue;
		used.add(field.name);
	}
	showAppearances(update, {pdf, root, form});
	return {bytes: update.apply(bytes), unknown: [...wanted.keys()].filter(name => !used.has(name))};
}
