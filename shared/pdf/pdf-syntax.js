// The syntax of PDF: reads the values in the source of a file, and writes values back. The source is a text with one
// character for each byte. A dictionary is a `Map`, an array is an array, and null, numbers and booleans are themselves.
//
// The file is untrusted input. The depth of a value has a limit, and a name from the file is only a key of a `Map`.

export const FORM_LIMITS = {bytes: 25e6, inflated: 40e6, objects: 100000, depth: 64, fields: 5000, pages: 200, textLength: 20000};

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

export const fail = message => {
	throw new Error(message);
};

/** The bytes as a text with one character for each byte. */
export const toLatin1 = bytes => {
	let out = "";
	for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
	return out;
};
export const fromLatin1 = str => {
	const out = new Uint8Array(str.length);
	for (let i = 0; i < str.length; ++i) out[i] = str.charCodeAt(i) & 255;
	return out;
};

// ----- Reading -----

const SPACE = new Set(["\0", "\t", "\n", "\f", "\r", " "]);
const DELIMITER = new Set(["(", ")", "<", ">", "[", "]", "{", "}", "/", "%"]);
const isRegular = ch => ch !== undefined && !SPACE.has(ch) && !DELIMITER.has(ch);

/** The position of the next character that is no space and in no comment. */
export function skipSpace (s, p) {
	for (;;) {
		while (SPACE.has(s[p])) p++;
		if (s[p] !== "%") return p;
		while (p < s.length && s[p] !== "\n" && s[p] !== "\r") p++;
	}
}

export function readWord (s, p) {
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

function readHex (s, p) {
	const end = s.indexOf(">", p + 1);
	if (end < 0) fail("PDF hex string does not end");
	let hex = s.slice(p + 1, end).replace(/[^0-9A-Fa-f]/g, "");
	if (hex.length % 2) hex += "0";
	let out = "";
	for (let i = 0; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
	return [new PdfString(out), end + 1];
}

function readDictionary (s, p, depth) {
	const dict = new Map();
	p += 2;
	for (;;) {
		p = skipSpace(s, p);
		if (s.startsWith(">>", p)) return [dict, p + 2];
		const [key, afterKey] = parseValue(s, p, depth + 1);
		if (!(key instanceof PdfName)) fail("PDF dictionary has a key that is no name");
		const [value, afterValue] = parseValue(s, afterKey, depth + 1);
		dict.set(key.name, value);
		p = afterValue;
	}
}

function readArray (s, p, depth) {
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

function readName (s, p) {
	const [word, end] = readWord(s, p + 1);
	return [new PdfName(word.replace(/#([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))), end];
}

const KEYWORDS = new Map([["true", true], ["false", false], ["null", null]]);

/** A number, a reference such as "12 0 R", or one of the words true, false and null. */
function readPlain (s, p) {
	const [word, end] = readWord(s, p);
	if (KEYWORDS.has(word)) return [KEYWORDS.get(word), end];
	if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) fail("PDF has a value that cannot be read");
	if (/^\d+$/.test(word)) {
		const ref = /[\0\t\n\f\r ]+(\d+)[\0\t\n\f\r ]+R(?![^\0\t\n\f\r ()<>[\]{}/%])/y;
		ref.lastIndex = end;
		const m = ref.exec(s);
		if (m) return [new PdfRef(Number(word), Number(m[1])), ref.lastIndex];
	}
	return [Number(word), end];
}

/** Parse one value at position `p`. Returns [value, end]. */
export function parseValue (s, p, depth = 0) {
	if (depth > FORM_LIMITS.depth) fail("PDF is nested too deeply");
	p = skipSpace(s, p);
	switch (s[p]) {
		case "<": return s[p + 1] === "<" ? readDictionary(s, p, depth) : readHex(s, p);
		case "(": return readLiteral(s, p);
		case "[": return readArray(s, p, depth);
		case "/": return readName(s, p);
		default: return readPlain(s, p);
	}
}

// ----- Writing -----

const hexOf = ch => ch.charCodeAt(0).toString(16).padStart(2, "0");
const isPlainInName = ch => isRegular(ch) && ch !== "#" && ch > " " && ch <= "~";
const serializeName = name => `/${Array.from(name, ch => (isPlainInName(ch) ? ch : `#${hexOf(ch)}`)).join("")}`;
const serializeNumber = n => (Number.isInteger(n) ? String(n) : String(Number(n.toFixed(6))));

/** The source of a value. */
export function serialize (v) {
	if (v === null || v === undefined) return "null";
	if (typeof v === "boolean") return String(v);
	if (typeof v === "number") return serializeNumber(v);
	if (v instanceof PdfName) return serializeName(v.name);
	if (v instanceof PdfString) return `<${Array.from(v.data, hexOf).join("")}>`;
	if (v instanceof PdfRef) return `${v.num} ${v.gen} R`;
	if (Array.isArray(v)) return `[${v.map(serialize).join(" ")}]`;
	return `<< ${[...v].map(([k, x]) => `${serializeName(k)} ${serialize(x)}`).join(" ")} >>`;
}

// ----- Text -----

/** The characters of a PDF text string: UTF-16 with a byte order mark, or one byte per character. */
export function decodeText (v) {
	if (v instanceof PdfName) return v.name;
	if (!(v instanceof PdfString)) return "";
	const d = v.data;
	if (d.charCodeAt(0) !== 0xFE || d.charCodeAt(1) !== 0xFF) return d;
	let out = "";
	for (let i = 2; i + 1 < d.length; i += 2) out += String.fromCharCode((d.charCodeAt(i) << 8) | d.charCodeAt(i + 1));
	return out;
}

/** The PDF text string for a text. */
export function encodeText (str) {
	if (/^[\x20-\x7E\n]*$/.test(str)) return new PdfString(str);
	let out = "\xFE\xFF";
	for (let i = 0; i < str.length; ++i) out += String.fromCharCode(str.charCodeAt(i) >> 8, str.charCodeAt(i) & 255);
	return new PdfString(out);
}
