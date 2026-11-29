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

export const FORM_LIMITS = {bytes: 25e6, inflated: 40e6, objects: 100000, depth: 64, fields: 5000, pages: 200, textLength: 20000};

const MULTILINE = 1 << 12;
const RADIO = 1 << 15;
const PUSHBUTTON = 1 << 16;

export class PdfName {
	constructor (name) { this.name = name; }
}
export class PdfString {
	constructor (data) { this.data = data; } // One character per byte.
}
export class PdfRef {
	constructor (num, gen = 0) {
		this.num = num;
		this.gen = gen;
	}
}

const fail = message => {
	throw new Error(message);
};

const toLatin1 = bytes => {
	let out = "";
	for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
	return out;
};
const fromLatin1 = str => {
	const out = new Uint8Array(str.length);
	for (let i = 0; i < str.length; ++i) out[i] = str.charCodeAt(i) & 255;
	return out;
};

// ----- Object syntax -----

const SPACE = new Set(["\0", "\t", "\n", "\f", "\r", " "]);
const DELIMITER = new Set(["(", ")", "<", ">", "[", "]", "{", "}", "/", "%"]);
const isRegular = ch => ch !== undefined && !SPACE.has(ch) && !DELIMITER.has(ch);

function skipSpace (s, p) {
	for (;;) {
		while (SPACE.has(s[p])) p++;
		if (s[p] !== "%") return p;
		while (p < s.length && s[p] !== "\n" && s[p] !== "\r") p++;
	}
}

function readWord (s, p) {
	let end = p;
	while (isRegular(s[end])) end++;
	return [s.slice(p, end), end];
}

const ESCAPES = {n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "(": "(", ")": ")", "\\": "\\"};

function readLiteral (s, p) {
	let depth = 1;
	let out = "";
	for (++p; p < s.length; ++p) {
		const ch = s[p];
		if (ch === "\\") {
			const next = s[++p];
			if (next >= "0" && next <= "7") {
				let oct = next;
				while (oct.length < 3 && s[p + 1] >= "0" && s[p + 1] <= "7") oct += s[++p];
				out += String.fromCharCode(parseInt(oct, 8) & 255);
			} else if (next === "\r") {
				if (s[p + 1] === "\n") p++;
			} else if (next !== "\n") out += ESCAPES[next] ?? next;
			continue;
		}
		if (ch === "(") depth++;
		else if (ch === ")" && --depth === 0) return [new PdfString(out), p + 1];
		out += ch;
	}
	return fail("PDF string does not end");
}

/** Parse one value at position `p`. Returns [value, end]. */
function parseValue (s, p, depth = 0) {
	if (depth > FORM_LIMITS.depth) fail("PDF is nested too deeply");
	p = skipSpace(s, p);
	const ch = s[p];
	if (ch === "<" && s[p + 1] === "<") {
		const dict = new Map();
		p += 2;
		for (;;) {
			p = skipSpace(s, p);
			if (s[p] === ">" && s[p + 1] === ">") return [dict, p + 2];
			const [key, afterKey] = parseValue(s, p, depth + 1);
			if (!(key instanceof PdfName)) fail("PDF dictionary has a key that is no name");
			const [value, afterValue] = parseValue(s, afterKey, depth + 1);
			dict.set(key.name, value);
			p = afterValue;
		}
	}
	if (ch === "<") {
		const end = s.indexOf(">", p + 1);
		if (end < 0) fail("PDF hex string does not end");
		let hex = s.slice(p + 1, end).replace(/[^0-9A-Fa-f]/g, "");
		if (hex.length % 2) hex += "0";
		let out = "";
		for (let i = 0; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
		return [new PdfString(out), end + 1];
	}
	if (ch === "(") return readLiteral(s, p);
	if (ch === "[") {
		const list = [];
		p += 1;
		for (;;) {
			p = skipSpace(s, p);
			if (s[p] === "]") return [list, p + 1];
			const [value, end] = parseValue(s, p, depth + 1);
			list.push(value);
			p = end;
		}
	}
	if (ch === "/") {
		const [word, end] = readWord(s, p + 1);
		return [new PdfName(word.replace(/#([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))), end];
	}
	const [word, end] = readWord(s, p);
	if (word === "true") return [true, end];
	if (word === "false") return [false, end];
	if (word === "null") return [null, end];
	if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) {
		if (/^\d+$/.test(word)) {
			const ref = /[\0\t\n\f\r ]+(\d+)[\0\t\n\f\r ]+R(?![^\0\t\n\f\r ()<>[\]{}/%])/y;
			ref.lastIndex = end;
			const m = ref.exec(s);
			if (m) return [new PdfRef(Number(word), Number(m[1])), ref.lastIndex];
		}
		return [Number(word), end];
	}
	return fail("PDF has a value that cannot be read");
}

const serializeName = name => `/${Array.from(name, ch => (isRegular(ch) && ch !== "#" && ch > " " && ch <= "~" ? ch : `#${ch.charCodeAt(0).toString(16).padStart(2, "0")}`)).join("")}`;
const serializeNumber = n => (Number.isInteger(n) ? String(n) : String(Number(n.toFixed(6))));

function serialize (v) {
	if (v === null || v === undefined) return "null";
	if (typeof v === "boolean") return String(v);
	if (typeof v === "number") return serializeNumber(v);
	if (v instanceof PdfName) return serializeName(v.name);
	if (v instanceof PdfString) return `<${Array.from(v.data, ch => ch.charCodeAt(0).toString(16).padStart(2, "0")).join("")}>`;
	if (v instanceof PdfRef) return `${v.num} ${v.gen} R`;
	if (Array.isArray(v)) return `[${v.map(serialize).join(" ")}]`;
	return `<< ${[...v].map(([k, x]) => `${serializeName(k)} ${serialize(x)}`).join(" ")} >>`;
}

/** The characters of a PDF text string: UTF-16 with a byte order mark, or one byte per character. */
function decodeText (v) {
	if (v instanceof PdfName) return v.name;
	if (!(v instanceof PdfString)) return "";
	const d = v.data;
	if (d.charCodeAt(0) !== 0xFE || d.charCodeAt(1) !== 0xFF) return d;
	let out = "";
	for (let i = 2; i + 1 < d.length; i += 2) out += String.fromCharCode((d.charCodeAt(i) << 8) | d.charCodeAt(i + 1));
	return out;
}

function encodeText (str) {
	if (/^[\x20-\x7E\n]*$/.test(str)) return new PdfString(str);
	let out = "\xFE\xFF";
	for (let i = 0; i < str.length; ++i) out += String.fromCharCode(str.charCodeAt(i) >> 8, str.charCodeAt(i) & 255);
	return new PdfString(out);
}

// ----- Streams -----

async function inflate (data, budget) {
	const stream = new Blob([fromLatin1(data)]).stream().pipeThrough(new DecompressionStream("deflate"));
	const reader = stream.getReader();
	const chunks = [];
	for (;;) {
		const {done, value} = await reader.read();
		if (done) break;
		budget.left -= value.length;
		if (budget.left < 0) {
			await reader.cancel();
			fail("PDF unpacks to too much data");
		}
		chunks.push(toLatin1(value));
	}
	return chunks.join("");
}

/** Undo the PNG row filters that cross-reference and object streams can use. */
function unpredict (data, columns) {
	if (!(columns > 0 && columns <= 64)) fail("PDF uses a predictor that is not supported");
	const row = columns + 1;
	const out = [];
	let previous = new Array(columns).fill(0);
	for (let p = 0; p + row <= data.length; p += row) {
		const type = data.charCodeAt(p);
		const current = new Array(columns);
		for (let i = 0; i < columns; ++i) {
			const raw = data.charCodeAt(p + 1 + i);
			const a = i ? current[i - 1] : 0;
			const b = previous[i];
			const c = i ? previous[i - 1] : 0;
			let add = 0;
			if (type === 1) add = a;
			else if (type === 2) add = b;
			else if (type === 3) add = (a + b) >> 1;
			else if (type === 4) {
				const guess = a + b - c;
				const pa = Math.abs(guess - a);
				const pb = Math.abs(guess - b);
				const pc = Math.abs(guess - c);
				add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
			}
			current[i] = (raw + add) & 255;
		}
		out.push(String.fromCharCode(...current));
		previous = current;
	}
	return out.join("");
}

async function decodeStream (dict, raw, budget) {
	let filters = dict.get("Filter") ?? [];
	if (!Array.isArray(filters)) filters = [filters];
	if (!filters.length) return raw;
	if (filters.length !== 1 || filters[0]?.name !== "FlateDecode") fail("PDF uses a compression that is not supported");
	let data = await inflate(raw, budget);
	let parms = dict.get("DecodeParms");
	if (Array.isArray(parms)) parms = parms[0];
	if (parms instanceof Map && parms.get("Predictor") >= 10) data = unpredict(data, parms.get("Columns") || 1);
	return data;
}

// ----- The file -----

/** Open a PDF. Returns an object with `get(num)`, `resolve(value)`, `decode(num)` and the trailer. */
export async function openPdf (bytes) {
	if (!(bytes instanceof Uint8Array) || bytes.length > FORM_LIMITS.bytes) fail("This is not a PDF file that can be read (too large or empty)");
	const s = toLatin1(bytes);
	if (!s.slice(0, 1024).includes("%PDF-")) fail("This is not a PDF file");
	const budget = {left: FORM_LIMITS.inflated};
	const entries = new Map(); // Object number -> {type: 1, offset} or {type: 2, stream, index}. The newest section wins.
	const cache = new Map();
	const packed = new Map(); // Object stream number -> Map of object number to value.

	/** Read "n g obj ... endobj" at an offset. */
	const readAt = (offset, lengthOf) => {
		const head = /[\0\t\n\f\r ]*(\d+)[\0\t\n\f\r ]+(\d+)[\0\t\n\f\r ]+obj/y;
		head.lastIndex = offset;
		const m = head.exec(s);
		if (!m) fail("PDF is damaged: no object where the table points");
		const [value, end] = parseValue(s, head.lastIndex);
		let p = skipSpace(s, end);
		if (!(value instanceof Map) || !s.startsWith("stream", p)) return {num: Number(m[1]), value, stream: null};
		p += 6;
		if (s[p] === "\r") p++;
		if (s[p] === "\n") p++;
		let length = value.get("Length");
		if (length instanceof PdfRef) length = lengthOf ? lengthOf(length) : null;
		if (!(Number.isInteger(length) && length >= 0 && p + length <= s.length)) fail("PDF is damaged: a stream has no valid length");
		return {num: Number(m[1]), value, stream: s.slice(p, p + length)};
	};

	const setEntry = (num, entry) => {
		if (!entries.has(num)) entries.set(num, entry);
		if (entries.size > FORM_LIMITS.objects) fail("PDF has too many objects");
	};

	const start = s.lastIndexOf("startxref");
	if (start < 0) fail("PDF is damaged: no cross-reference table");
	const startxref = Number(readWord(s, skipSpace(s, start + 9))[0]);
	let trailer = null;
	let xrefIsStream = false;
	const seen = new Set();
	const queue = [startxref];
	while (queue.length && seen.size < 64) {
		const at = queue.shift();
		if (!Number.isInteger(at) || at < 0 || at >= s.length || seen.has(at)) continue;
		seen.add(at);
		let dict;
		if (s.startsWith("xref", at)) {
			let p = at + 4;
			for (;;) {
				p = skipSpace(s, p);
				if (s.startsWith("trailer", p)) break;
				const section = /(\d+)[ \t]+(\d+)/y;
				section.lastIndex = p;
				const m = section.exec(s);
				if (!m || Number(m[2]) > FORM_LIMITS.objects) fail("PDF is damaged: bad cross-reference table");
				p = section.lastIndex;
				for (let i = 0; i < Number(m[2]); ++i) {
					const line = /[\0\t\n\f\r ]*(\d{10})[ \t]+(\d{5})[ \t]+([nf])/y;
					line.lastIndex = p;
					const e = line.exec(s);
					if (!e) fail("PDF is damaged: bad cross-reference entry");
					p = line.lastIndex;
					if (e[3] === "n") setEntry(Number(m[1]) + i, {type: 1, offset: Number(e[1]), gen: Number(e[2])});
				}
			}
			dict = parseValue(s, p + 7)[0];
			if (dict.has("XRefStm")) queue.unshift(dict.get("XRefStm"));
		} else {
			const object = readAt(at);
			dict = object.value;
			if (!(dict instanceof Map) || dict.get("Type")?.name !== "XRef" || object.stream == null) fail("PDF is damaged: bad cross-reference stream");
			if (at === startxref) xrefIsStream = true;
			const data = await decodeStream(dict, object.stream, budget);
			const widths = dict.get("W");
			if (!Array.isArray(widths) || widths.length !== 3 || widths.some(w => !(Number.isInteger(w) && w >= 0 && w <= 8))) fail("PDF is damaged: bad cross-reference widths");
			const index = dict.get("Index") ?? [0, dict.get("Size")];
			let p = 0;
			const read = width => {
				let n = 0;
				for (let i = 0; i < width; ++i) n = n * 256 + data.charCodeAt(p++);
				return n;
			};
			const rowSize = widths[0] + widths[1] + widths[2];
			for (let k = 0; k + 1 < index.length; k += 2) {
				for (let i = 0; i < index[k + 1] && rowSize && p + rowSize <= data.length; ++i) {
					const type = widths[0] ? read(widths[0]) : 1;
					const second = read(widths[1]);
					const third = read(widths[2]);
					if (type === 1) setEntry(index[k] + i, {type: 1, offset: second, gen: third});
					else if (type === 2) setEntry(index[k] + i, {type: 2, stream: second, index: third, gen: 0});
				}
			}
		}
		trailer ??= dict;
		if (dict.has("Prev")) queue.push(dict.get("Prev"));
	}
	if (!trailer) fail("PDF is damaged: no trailer");
	if (trailer.has("Encrypt")) fail("This PDF is encrypted. Save an unprotected copy first.");

	const lengthOf = ref => {
		const e = entries.get(ref.num);
		return e?.type === 1 ? readAt(e.offset).value : null;
	};

	// Unpack the object streams once, so that all later lookups need no waiting.
	for (const number of new Set([...entries.values()].filter(e => e.type === 2).map(e => e.stream))) {
		const e = entries.get(number);
		if (e?.type !== 1) fail("PDF is damaged: an object stream is missing");
		const object = readAt(e.offset, lengthOf);
		if (object.stream == null) fail("PDF is damaged: an object stream is empty");
		const data = await decodeStream(object.value, object.stream, budget);
		const count = object.value.get("N");
		const first = object.value.get("First");
		if (!(Number.isInteger(count) && count >= 0 && count <= FORM_LIMITS.objects && Number.isInteger(first))) fail("PDF is damaged: bad object stream");
		const header = data.slice(0, first).trim().split(/\s+/).map(Number);
		const values = new Map();
		for (let i = 0; i < count; ++i) values.set(header[i * 2], parseValue(data, first + header[i * 2 + 1])[0]);
		packed.set(number, values);
	}

	const get = num => {
		if (cache.has(num)) return cache.get(num);
		const e = entries.get(num);
		let object = {num, value: null, stream: null};
		if (e?.type === 1) object = readAt(e.offset, lengthOf);
		else if (e?.type === 2) object = {num, value: packed.get(e.stream)?.get(num) ?? null, stream: null};
		cache.set(num, object);
		return object;
	};
	const resolve = value => {
		for (let i = 0; i < 16 && value instanceof PdfRef; ++i) value = get(value.num).value;
		return value instanceof PdfRef ? null : value;
	};
	return {
		source: s,
		trailer,
		startxref,
		xrefIsStream,
		maxNumber: Math.max(0, ...entries.keys()),
		generation: num => (entries.get(num)?.type === 1 ? entries.get(num).gen || 0 : 0),
		get,
		resolve,
		decode: async num => {
			const object = get(num);
			return object.stream == null ? "" : decodeStream(object.value, object.stream, budget);
		},
	};
}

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

function fieldsOf (pdf) {
	const {root, pages} = pageRefs(pdf);
	const form = pdf.resolve(root.get("AcroForm"));
	const fields = [];
	pages.forEach((page, pageIndex) => {
		const annots = pdf.resolve(page.get("Annots"));
		if (!Array.isArray(annots)) return;
		for (const ref of annots) {
			if (fields.length >= FORM_LIMITS.fields) return;
			const chain = chainOf(pdf, ref);
			if (chain[0]?.dict.get("Subtype")?.name !== "Widget") continue;
			const inherited = key => pdf.resolve(chain.find(c => c.dict.has(key))?.dict.get(key));
			const named = chain.filter(c => c.dict.has("T"));
			if (!named.length) continue;
			const name = named.map(c => decodeText(pdf.resolve(c.dict.get("T")))).reverse().join(".");
			const kind = inherited("FT")?.name;
			const flags = inherited("Ff") || 0;
			const type = kind === "Tx" ? "text" : kind === "Btn" && !(flags & PUSHBUTTON) ? (flags & RADIO ? "radio" : "check") : "other";
			const box = pdf.resolve(chain[0].dict.get("Rect"));
			if (!Array.isArray(box) || box.length !== 4) continue;
			const [a, b, c, d] = box.map(x => Number(pdf.resolve(x)) || 0);
			const states = pdf.resolve(pdf.resolve(chain[0].dict.get("AP"))?.get?.("N"));
			const align = inherited("Q") ?? pdf.resolve(form?.get?.("Q")) ?? 0;
			fields.push({
				name,
				type,
				page: pageIndex,
				rect: [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)],
				multiline: type === "text" && !!(flags & MULTILINE),
				maxLen: inherited("MaxLen") || null,
				align: align === 1 || align === 2 ? align : 0,
				onValue: type === "check" || type === "radio" ? (states instanceof Map ? [...states.keys()].find(k => k !== "Off") : null) || "Yes" : null,
				value: decodeText(inherited("V")),
				widget: chain[0].num,
				field: named[0].num,
			});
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

const num = v => String(Math.round(v * 100) / 100);

/** The drawing commands for the text of one field, in the coordinates of its box. */
function drawText (text, width, height, {multiline, align, maxSize}) {
	const pad = 2;
	const room = Math.max(1, width - pad * 2);
	let size;
	let lines;
	if (multiline) {
		size = Math.max(5, Math.min(maxSize || 9, 24));
		for (;;) {
			lines = wrap(text, "regular", size, room);
			if (lines.length * size * 1.2 <= height - pad * 2 || size <= 5) break;
			size = Math.max(5, size - 0.5);
		}
		const fit = Math.max(1, Math.floor((height - pad * 2) / (size * 1.2)));
		if (lines.length > fit) {
			lines = lines.slice(0, fit);
			let last = lines[fit - 1];
			while (last && measure(`${last}…`, "regular", size) > room) last = last.slice(0, -1);
			lines[fit - 1] = `${last}…`;
		}
	} else {
		const line = text.replace(/\n/g, " ");
		size = Math.max(4, Math.min(maxSize || 12, (height - 2) * 0.8));
		while (size > 4 && measure(line, "regular", size) > room) size = Math.max(4, size - 0.5);
		let shown = line;
		if (measure(shown, "regular", size) > room) {
			while (shown && measure(`${shown}…`, "regular", size) > room) shown = shown.slice(0, -1);
			shown = `${shown}…`;
		}
		lines = [shown];
	}
	const out = [`/Tx BMC q 0 0 ${num(width)} ${num(height)} re W n 0 g`];
	lines.forEach((line, i) => {
		if (!line) return;
		const w = measure(line, "regular", size);
		const x = align === 1 ? (width - w) / 2 : align === 2 ? width - pad - w : pad;
		const y = multiline ? height - pad - size * 0.85 - i * size * 1.2 : Math.max(1, (height - size * 0.72) / 2);
		out.push(`BT /Helv ${num(size)} Tf ${num(Math.max(pad, x))} ${num(y)} Td ${pdfString(line)} Tj ET`);
	});
	out.push("Q EMC");
	return out.join("\n");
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
	const changed = new Map(); // Object number -> new dictionary.
	const added = new Map(); // New object number -> source text.
	let next = Math.max(pdf.maxNumber + 1, Number(pdf.trailer.get("Size")) || 0);
	const edit = number => {
		if (!changed.has(number)) changed.set(number, new Map(pdf.get(number).value));
		return changed.get(number);
	};
	const font = next++;
	added.set(font, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");

	const used = new Set();
	for (const field of fields) {
		if (!wanted.has(field.name)) continue;
		const given = wanted.get(field.name);
		if (field.type === "check" && typeof given === "boolean") {
			const state = new PdfName(given ? field.onValue : "Off");
			edit(field.field).set("V", state);
			edit(field.widget).set("AS", state);
			used.add(field.name);
		} else if (field.type === "text" && given != null && typeof given !== "boolean") {
			const options = typeof given === "object" ? given : {text: given};
			const multiline = options.multiline ?? field.multiline;
			let text = String(options.text ?? "").replace(/\r\n?/g, "\n").slice(0, FORM_LIMITS.textLength);
			if (field.maxLen) text = text.slice(0, field.maxLen);
			edit(field.field).set("V", encodeText(text));
			const width = field.rect[2] - field.rect[0];
			const height = field.rect[3] - field.rect[1];
			const content = drawText(winAnsi(text, FORM_LIMITS.textLength, true), width, height, {multiline, align: options.align ?? field.align, maxSize: options.maxSize});
			const appearance = next++;
			added.set(appearance, `<< /Type /XObject /Subtype /Form /BBox [0 0 ${num(width)} ${num(height)}] /Resources << /Font << /Helv ${font} 0 R >> >> /Length ${content.length} >>\nstream\n${content}\nendstream`);
			edit(field.widget).set("AP", new Map([["N", new PdfRef(appearance)]]));
			used.add(field.name);
		}
	}

	// Viewers must show the new appearances. An XFA part would replace the normal form, so it goes too.
	if (form.has("NeedAppearances") || form.has("XFA")) {
		const formRef = root.get("AcroForm");
		const target = formRef instanceof PdfRef ? edit(formRef.num) : new Map(form);
		target.delete("NeedAppearances");
		target.delete("XFA");
		if (!(formRef instanceof PdfRef)) edit(pdf.trailer.get("Root").num).set("AcroForm", target);
	}

	// ----- The update -----
	let tail = "\n";
	const offsets = new Map();
	const base = pdf.source.length;
	const write = (number, generation, body) => {
		offsets.set(number, {offset: base + tail.length, generation});
		tail += `${number} ${generation} obj\n${body}\nendobj\n`;
	};
	for (const [number, dict] of changed) write(number, pdf.generation(number), serialize(dict));
	for (const [number, body] of added) write(number, 0, body);

	const keep = ["Root", "Info", "ID"].filter(k => pdf.trailer.has(k)).map(k => `/${k} ${serialize(pdf.trailer.get(k))}`).join(" ");
	const xrefAt = base + tail.length;
	const asStream = pdf.xrefIsStream;
	const xrefNumber = asStream ? next++ : null;
	if (asStream) offsets.set(xrefNumber, {offset: xrefAt, generation: 0});
	const numbers = [...offsets.keys()].sort((a, b) => a - b);
	const sections = [];
	for (const n of numbers) {
		const last = sections[sections.length - 1];
		if (last && n === last[0] + last.length) last.push(n);
		else sections.push(Object.assign([n], {}));
	}
	if (asStream) {
		let data = "";
		for (const n of numbers) {
			const {offset, generation} = offsets.get(n);
			data += String.fromCharCode(1, (offset >>> 24) & 255, (offset >>> 16) & 255, (offset >>> 8) & 255, offset & 255, (generation >> 8) & 255, generation & 255);
		}
		const index = sections.map(x => `${x[0]} ${x.length}`).join(" ");
		tail += `${xrefNumber} 0 obj\n<< /Type /XRef /Size ${next} ${keep} /Prev ${pdf.startxref} /W [1 4 2] /Index [${index}] /Length ${data.length} >>\nstream\n${data}\nendstream\nendobj\n`;
	} else {
		tail += "xref\n";
		for (const section of sections) {
			tail += `${section[0]} ${section.length}\n`;
			for (const n of section) tail += `${String(offsets.get(n).offset).padStart(10, "0")} ${String(offsets.get(n).generation).padStart(5, "0")} n \n`;
		}
		tail += `trailer\n<< /Size ${next} ${keep} /Prev ${pdf.startxref} >>\n`;
	}
	tail += `startxref\n${xrefAt}\n%%EOF\n`;

	const out = new Uint8Array(base + tail.length);
	out.set(bytes);
	out.set(fromLatin1(tail), base);
	return {bytes: out, unknown: [...wanted.keys()].filter(name => !used.has(name))};
}
