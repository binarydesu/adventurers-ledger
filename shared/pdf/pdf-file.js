// Opens a PDF file: finds its objects through the cross-reference sections and unpacks its streams.
//
// The file is untrusted input. The number of objects, the unpacked size and the steps through references have limits,
// and a chain of sections that comes back to its start ends.
import {FORM_LIMITS, PdfRef, fail, fromLatin1, parseValue, readWord, skipSpace, toLatin1} from "./pdf-syntax.js";

// ----- Streams -----

/** Unpack a stream. `budget.left` is what all streams of the file together can still unpack to. */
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

/** The Paeth predictor of PNG: the neighbor that is closest to left + up - corner. */
function paeth (left, up, corner) {
	const guess = left + up - corner;
	const toLeft = Math.abs(guess - left);
	const toUp = Math.abs(guess - up);
	const toCorner = Math.abs(guess - corner);
	if (toLeft <= toUp && toLeft <= toCorner) return left;
	return toUp <= toCorner ? up : corner;
}

/** What each PNG row filter adds to a byte. Any other filter adds nothing. */
const ROW_FILTERS = new Map([
	[1, left => left],
	[2, (left, up) => up],
	[3, (left, up) => (left + up) >> 1],
	[4, paeth],
]);

/** Undo the PNG row filters that cross-reference and object streams can use. */
function unpredict (data, columns) {
	if (!(columns > 0 && columns <= 64)) fail("PDF uses a predictor that is not supported");
	const row = columns + 1;
	const out = [];
	let previous = new Array(columns).fill(0);
	for (let p = 0; p + row <= data.length; p += row) {
		const filter = ROW_FILTERS.get(data.charCodeAt(p));
		const current = new Array(columns);
		for (let i = 0; i < columns; ++i) {
			const left = i ? current[i - 1] : 0;
			const corner = i ? previous[i - 1] : 0;
			current[i] = (data.charCodeAt(p + 1 + i) + (filter ? filter(left, previous[i], corner) : 0)) & 255;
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

// ----- Objects -----

/** Read "n g obj ... endobj" at an offset. `lengthOf` gives the length of a stream that is a reference. */
function readObject (s, offset, lengthOf = null) {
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
}

// ----- Cross-reference sections -----

/** Where each object is: {type: 1, offset, gen} in the file, or {type: 2, stream, index, gen} in an object stream. */
class Entries extends Map {
	/** The sections come from the newest to the oldest, so the first entry of an object wins. */
	add (num, entry) {
		if (!this.has(num)) this.set(num, entry);
		if (this.size > FORM_LIMITS.objects) fail("PDF has too many objects");
	}
}

/** Read an "xref" table. Returns its trailer. */
function readTable (s, at, entries) {
	let p = at + 4;
	for (;;) {
		p = skipSpace(s, p);
		if (s.startsWith("trailer", p)) return parseValue(s, p + 7)[0];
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
			if (e[3] === "n") entries.add(Number(m[1]) + i, {type: 1, offset: Number(e[1]), gen: Number(e[2])});
		}
	}
}

const isWidth = w => Number.isInteger(w) && w >= 0 && w <= 8;

/** Read a cross-reference stream. Returns its dictionary, which is also the trailer. */
async function readTableStream (s, at, entries, budget) {
	const {value: dict, stream} = readObject(s, at);
	if (!(dict instanceof Map) || dict.get("Type")?.name !== "XRef" || stream == null) fail("PDF is damaged: bad cross-reference stream");
	const data = await decodeStream(dict, stream, budget);
	const widths = dict.get("W");
	if (!Array.isArray(widths) || widths.length !== 3 || !widths.every(isWidth)) fail("PDF is damaged: bad cross-reference widths");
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
			if (type === 1) entries.add(index[k] + i, {type: 1, offset: second, gen: third});
			else if (type === 2) entries.add(index[k] + i, {type: 2, stream: second, index: third, gen: 0});
		}
	}
	return dict;
}

/** Follow the sections from the newest one. `trailer` is the one of the newest section. */
async function readSections (s, budget) {
	const start = s.lastIndexOf("startxref");
	if (start < 0) fail("PDF is damaged: no cross-reference table");
	const startxref = Number(readWord(s, skipSpace(s, start + 9))[0]);
	const entries = new Entries();
	const isTable = at => s.startsWith("xref", at);
	let trailer = null;
	const seen = new Set();
	const queue = [startxref];
	while (queue.length && seen.size < 64) {
		const at = queue.shift();
		if (!Number.isInteger(at) || at < 0 || at >= s.length || seen.has(at)) continue;
		seen.add(at);
		const dict = isTable(at) ? readTable(s, at, entries) : await readTableStream(s, at, entries, budget);
		if (isTable(at) && dict.has("XRefStm")) queue.unshift(dict.get("XRefStm"));
		trailer ??= dict;
		if (dict.has("Prev")) queue.push(dict.get("Prev"));
	}
	if (!trailer) fail("PDF is damaged: no trailer");
	if (trailer.has("Encrypt")) fail("This PDF is encrypted. Save an unprotected copy first.");
	return {entries, trailer, startxref, xrefIsStream: !isTable(startxref)};
}

/** The values in an object stream, by the number of the object. */
async function unpackObjects ({value: dict, stream}, budget) {
	if (stream == null) fail("PDF is damaged: an object stream is empty");
	const data = await decodeStream(dict, stream, budget);
	const count = dict.get("N");
	const first = dict.get("First");
	const isValid = Number.isInteger(count) && count >= 0 && count <= FORM_LIMITS.objects && Number.isInteger(first);
	if (!isValid) fail("PDF is damaged: bad object stream");
	const header = data.slice(0, first).trim().split(/\s+/).map(Number);
	const values = new Map();
	for (let i = 0; i < count; ++i) values.set(header[i * 2], parseValue(data, first + header[i * 2 + 1])[0]);
	return values;
}

// ----- The file -----

/**
 * Open a PDF. Returns `get(num)` for an object, `resolve(value)` for the value behind a reference, `decode(num)` for the
 * unpacked stream of an object, `generation(num)`, the trailer, and what an update of the file needs.
 */
export async function openPdf (bytes) {
	if (!(bytes instanceof Uint8Array) || bytes.length > FORM_LIMITS.bytes) fail("This is not a PDF file that can be read (too large or empty)");
	const s = toLatin1(bytes);
	if (!s.slice(0, 1024).includes("%PDF-")) fail("This is not a PDF file");
	const budget = {left: FORM_LIMITS.inflated};
	const {entries, trailer, startxref, xrefIsStream} = await readSections(s, budget);

	const lengthOf = ref => {
		const e = entries.get(ref.num);
		return e?.type === 1 ? readObject(s, e.offset).value : null;
	};

	// Unpack the object streams once, so that all later lookups need no waiting.
	const packed = new Map(); // Object stream number -> Map of object number to value.
	for (const number of new Set([...entries.values()].filter(e => e.type === 2).map(e => e.stream))) {
		const e = entries.get(number);
		if (e?.type !== 1) fail("PDF is damaged: an object stream is missing");
		packed.set(number, await unpackObjects(readObject(s, e.offset, lengthOf), budget));
	}

	const cache = new Map();
	const get = num => {
		if (cache.has(num)) return cache.get(num);
		const e = entries.get(num);
		let object = {num, value: null, stream: null};
		if (e?.type === 1) object = readObject(s, e.offset, lengthOf);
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
