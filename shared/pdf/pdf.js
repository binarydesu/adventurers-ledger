// A small PDF writer without dependencies. Pure functions: no DOM, no Node built-ins.
//
// What it can do: pages, the three standard fonts Helvetica, Helvetica-Bold and Helvetica-Oblique with
// WinAnsi text, lines, rectangles, circles and wrapped text. Coordinates start at the top left of the page
// and use points (1/72 inch).
//
// Safety: every text that goes into the file is first converted to WinAnsi bytes (`winAnsi`). A character
// that has no WinAnsi code becomes "?". Control and invisible format characters are dropped. The writer
// writes each string as a PDF literal in which every byte outside the plain ASCII letters is an octal escape,
// and the characters ( ) and \ are octal escapes too. A text can therefore never end a string, open an
// object or change the content stream. The whole file contains only ASCII characters.
import {fromLatin1} from "./pdf-syntax.js";

export const PAPER = {a4: [595.28, 841.89], letter: [612, 792]};

/** Hard limits. They protect the browser from a character document that is far too large. */
export const LIMITS = {maxPages: 40, maxStringLength: 2000, maxOperations: 60000};

// Characters 0x80 to 0x9F of Windows-1252 that have a Unicode equivalent. The other codes in this range are not used.
const CP1252 = new Map([
	[0x20AC, 0x80], [0x201A, 0x82], [0x0192, 0x83], [0x201E, 0x84], [0x2026, 0x85], [0x2020, 0x86], [0x2021, 0x87],
	[0x02C6, 0x88], [0x2030, 0x89], [0x0160, 0x8A], [0x2039, 0x8B], [0x0152, 0x8C], [0x017D, 0x8E], [0x2018, 0x91],
	[0x2019, 0x92], [0x201C, 0x93], [0x201D, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97], [0x02DC, 0x98],
	[0x2122, 0x99], [0x0161, 0x9A], [0x203A, 0x9B], [0x0153, 0x9C], [0x017E, 0x9E], [0x0178, 0x9F],
]);

// Look-alike replacements for common characters that WinAnsi lacks.
const FALLBACK = new Map([
	[0x2212, "-"], [0x2011, "-"], [0x2012, "-"], [0x2015, "-"], [0x2010, "-"], [0x00A0, " "], [0x2002, " "], [0x2003, " "],
	[0x2009, " "], [0x202F, " "], [0x3000, " "], [0x2032, "'"], [0x2033, "\""], [0x2215, "/"], [0x2044, "/"],
	[0x2264, "<="], [0x2265, ">="], [0x2192, "->"], [0x2190, "<-"], [0x2713, "x"], [0x2610, "[ ]"], [0x2611, "[x]"],
	[0x25CF, "*"], [0x25CB, "o"], [0x2605, "*"], [0x2606, "*"], [0x0131, "i"], [0x2248, "~"], [0x2260, "!="], [0x221E, "inf"],
]);

/** The WinAnsi byte of a character that `winAnsi` returned. Any other character gives "?". */
export function byteOf (ch) {
	const cp = typeof ch === "number" ? ch : ch.charCodeAt(0);
	if (cp < 256) return cp;
	return CP1252.get(cp) ?? 63;
}

const ELLIPSIS = "…";
/** The same for a name in a box: a text that is longer than `max` ends with "…", so that the reader sees the cut. */
export function cutText (value, max) {
	const whole = winAnsi(value, max + 1);
	return whole.length > max ? `${whole.slice(0, max - 1).trimEnd()}${ELLIPSIS}` : whole;
}

/**
 * Convert any value to a string that WinAnsi can show, and cut it at `max` characters. The result holds only
 * the characters 0x20 to 0x7E, 0xA1 to 0xFF, the Windows-1252 extras (for example the euro sign and curly
 * quotes) and, when `keepNewlines` is true, "\n". The function is idempotent: a second call changes nothing.
 * Other characters become a look-alike or "?". Control characters, invisible format characters and combining
 * marks are dropped. Tabs become spaces.
 */
export function winAnsi (value, max = LIMITS.maxStringLength, keepNewlines = false) {
	if (value == null) return "";
	let str = typeof value === "string" ? value : typeof value === "number" || typeof value === "boolean" ? String(value) : "";
	if (str.length > max * 4) str = str.slice(0, max * 4);
	str = str.normalize("NFC"); // "e" and a combining accent become one letter that WinAnsi has.
	let out = "";
	for (const ch of str) {
		if (out.length >= max) break;
		const cp = ch.codePointAt(0);
		if (cp === 10 || cp === 13 || cp === 0x2028 || cp === 0x2029 || cp === 0x85) {
			if (keepNewlines) {
				if (cp === 13) continue;
				out += "\n";
			} else out += " ";
			continue;
		}
		if (cp === 9) {
			out += " ";
			continue;
		}
		if (cp < 32 || cp === 127 || (cp >= 0x80 && cp < 0xA0 && !CP1252.has(cp))) continue;
		if (/^\p{Cf}$/u.test(ch) && cp !== 0xAD) continue; // Zero-width and direction marks.
		if (/^\p{M}$/u.test(ch)) continue; // Combining marks: the base letter stays.
		if (cp === 0xAD) {
			out += "-";
			continue;
		}
		if (cp < 127 || (cp >= 0xA0 && cp <= 0xFF)) {
			out += cp === 0xA0 ? " " : ch;
			continue;
		}
		if (CP1252.has(cp)) {
			out += ch;
			continue;
		}
		if (FALLBACK.has(cp)) {
			out += FALLBACK.get(cp);
			continue;
		}
		out += "?";
	}
	return out;
}

// Advance widths in 1/1000 em for the codes 32 to 126 (Adobe font metrics), 16 in a row.
// Helvetica-Oblique has the widths of Helvetica.
const W_REGULAR = [
	278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
	556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
	1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
	667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
	333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
	556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const W_BOLD = [
	278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
	556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
	975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
	667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
	333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
	611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];

const FONTS = {
	regular: {key: "F1", base: "Helvetica", widths: W_REGULAR, wide: 556},
	bold: {key: "F2", base: "Helvetica-Bold", widths: W_BOLD, wide: 611},
	italic: {key: "F3", base: "Helvetica-Oblique", widths: W_REGULAR, wide: 556},
};

// Latin-1 letters with an accent take the width of their base letter. Other codes above 126 get an average width.
function widthOf (font, code) {
	if (code >= 32 && code <= 126) return font.widths[code - 32];
	if (code === 0xA0) return font.widths[0];
	if (code >= 0xC0 && code <= 0xFF) {
		const base = String.fromCharCode(code).normalize("NFD").charCodeAt(0);
		if (base >= 32 && base <= 126) return font.widths[base - 32];
	}
	return font.wide;
}

/** Width of a WinAnsi string in points. */
export function measure (str, fontName = "regular", size = 10) {
	const font = FONTS[fontName] || FONTS.regular;
	let w = 0;
	for (let i = 0; i < str.length; ++i) w += widthOf(font, byteOf(str.charCodeAt(i)));
	return (w * size) / 1000;
}

/**
 * Break a WinAnsi string into lines that fit `maxWidth`. "\n" starts a new line. A word wider than the
 * line is cut. Empty lines stay, so that paragraphs keep their gaps.
 */
export function wrap (str, fontName, size, maxWidth) {
	const lines = [];
	for (const para of str.split("\n")) {
		let line = "";
		for (let word of para.split(" ")) {
			if (!word) continue;
			for (;;) {
				const cand = line ? `${line} ${word}` : word;
				if (measure(cand, fontName, size) <= maxWidth) {
					line = cand;
					break;
				}
				if (line) {
					lines.push(line);
					line = "";
					continue;
				}
				// A single word that is too wide: cut it at the last character that fits.
				let n = 1;
				while (n < word.length && measure(word.slice(0, n + 1), fontName, size) <= maxWidth) n++;
				lines.push(word.slice(0, n));
				word = word.slice(n);
				if (!word) break;
			}
		}
		lines.push(line);
	}
	return lines;
}

const num = v => {
	const n = Number(v);
	if (!Number.isFinite(n)) return "0";
	return String(Math.round(n * 100) / 100);
};

const clamp01 = v => Math.min(1, Math.max(0, Number.isFinite(Number(v)) ? Number(v) : 0));
const color = c => (Array.isArray(c) ? c.slice(0, 3) : [0, 0, 0]).map(clamp01).map(num).join(" ");

/** The characters that a PDF string can have as they are. */
const PLAIN_IN_STRING = /[0-9A-Za-z .,:;!?\-+*=_'"#&@|~^`$]/;

/** A PDF literal string from a `winAnsi` string: pure ASCII. Parentheses, backslash, control and high characters are octal escapes. */
export function pdfString (text) {
	let out = "(";
	for (let i = 0; i < text.length; ++i) {
		const c = byteOf(text.charCodeAt(i));
		const ch = String.fromCharCode(c);
		out += PLAIN_IN_STRING.test(ch) ? ch : `\\${c.toString(8).padStart(3, "0")}`;
	}
	return `${out})`;
}

/** The commands that set the colors of a shape. */
function shapeColors ({fill, stroke, lineWidth}) {
	const out = [];
	if (fill) out.push(`${color(fill)} rg`);
	if (stroke) out.push(`${color(stroke)} RG ${num(lineWidth)} w`);
	return out;
}

/** The command that draws the path of a shape: fill and line, fill, line, or nothing. */
function shapeEnd ({fill, stroke}) {
	if (fill) return stroke ? "B" : "f";
	return stroke ? "S" : "n";
}

/** The path of a circle, as four curves. The center (x, y) counts from the bottom of the page. */
function circlePath (x, y, r) {
	const k = 0.5523 * r;
	const curve = (...points) => `${points.map(num).join(" ")} c`;
	return [
		`${num(x + r)} ${num(y)} m`,
		curve(x + r, y + k, x + k, y + r, x, y + r),
		curve(x - k, y + r, x - r, y + k, x - r, y),
		curve(x - r, y - k, x - k, y - r, x, y - r),
		curve(x + k, y - r, x + r, y - k, x + r, y),
		"h",
	].join(" ");
}

/** The place of a page in the list of the objects. Its content comes directly after it. */
const pageNumber = i => 7 + i * 2;

/** The source of a file: the parts that all files have, then a page and a content stream for each entry in `pages`. */
function fileSource ({title, width, height, pages}) {
	const bodies = [
		"<< /Type /Catalog /Pages 2 0 R >>",
		`<< /Type /Pages /Kids [${pages.map((_, i) => `${pageNumber(i)} 0 R`).join(" ")}] /Count ${pages.length} >>`,
		...Object.values(FONTS).map(f => `<< /Type /Font /Subtype /Type1 /BaseFont /${f.base} /Encoding /WinAnsiEncoding >>`),
		`<< /Title ${pdfString(winAnsi(title, 200))} /Producer ${pdfString("Adventurer's Ledger")} >>`,
	];
	const fonts = Object.values(FONTS).map((f, i) => `/${f.key} ${3 + i} 0 R`).join(" ");
	pages.forEach((commands, i) => {
		const box = `/MediaBox [0 0 ${num(width)} ${num(height)}]`;
		bodies.push(`<< /Type /Page /Parent 2 0 R ${box} /Resources << /Font << ${fonts} >> >> /Contents ${pageNumber(i) + 1} 0 R >>`);
		const content = `${commands.join("\n")}\n`;
		bodies.push(`<< /Length ${content.length} >>\nstream\n${content}endstream`);
	});
	const total = bodies.length + 1;
	let out = "%PDF-1.4\n";
	let table = `xref\n0 ${total}\n0000000000 65535 f \n`;
	bodies.forEach((body, i) => {
		table += `${String(out.length).padStart(10, "0")} 00000 n \n`;
		out += `${i + 1} 0 obj\n${body}\nendobj\n`;
	});
	return `${out}${table}trailer\n<< /Size ${total} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${out.length}\n%%EOF\n`;
}

/**
 * Start a document. Drawing methods write to the current page. `finish()` returns the file as Uint8Array.
 */
export function createPdf ({title = "", paper = "a4", maxPages = LIMITS.maxPages} = {}) {
	const [width, height] = PAPER[paper] || PAPER.a4;
	const pages = [];
	let ops = 0;
	let finished = false;
	const limit = Math.min(Math.max(1, Math.floor(Number(maxPages)) || 1), LIMITS.maxPages);

	let current = -1;
	const cur = () => {
		if (!pages.length) throw new Error("PDF has no page: call addPage first");
		return pages[current];
	};
	const emit = s => {
		if (++ops > LIMITS.maxOperations) throw new RangeError("PDF is too large");
		cur().push(s);
	};
	const y0 = y => height - y;

	const doc = {
		width,
		height,
		get pageCount () { return pages.length; },
		get canAddPage () { return pages.length < limit; },
		/** Start a new page. Returns false (and does nothing) when the page limit is reached. */
		addPage () {
			if (pages.length >= limit) return false;
			pages.push([]);
			current = pages.length - 1;
			return true;
		},
		/** Make an earlier page the target of the next drawing calls (for page numbers). `addPage` makes the new page current again. */
		selectPage (index) {
			const i = Math.floor(Number(index));
			if (!(i >= 0 && i < pages.length)) throw new RangeError("PDF page does not exist");
			current = i;
		},
		measure,
		wrap,
		/** Draw one line of text. `y` is the baseline. Returns the width. */
		text (x, y, str, {font = "regular", size = 10, color: col = [0, 0, 0], align = "left", width: boxWidth = 0} = {}) {
			const s = winAnsi(str, LIMITS.maxStringLength);
			if (!s) return 0;
			const f = FONTS[font] || FONTS.regular;
			const sz = Math.min(Math.max(Number(size) || 10, 1), 200);
			const w = measure(s, font, sz);
			const px = align === "center" ? x + (boxWidth - w) / 2 : align === "right" ? x + boxWidth - w : x;
			emit(`BT /${f.key} ${num(sz)} Tf ${color(col)} rg ${num(px)} ${num(y0(y))} Td ${pdfString(s)} Tj ET`);
			return w;
		},
		line (x1, y1, x2, y2, {width: lw = 0.5, color: col = [0, 0, 0]} = {}) {
			emit(`${color(col)} RG ${num(lw)} w ${num(x1)} ${num(y0(y1))} m ${num(x2)} ${num(y0(y2))} l S`);
		},
		/** A rectangle. `y` is the top edge. */
		rect (x, y, w, h, {fill = null, stroke = [0, 0, 0], lineWidth = 0.5} = {}) {
			const colors = shapeColors({fill, stroke, lineWidth});
			emit([...colors, `${num(x)} ${num(y0(y + h))} ${num(w)} ${num(h)} re ${shapeEnd({fill, stroke})}`].join(" "));
		},
		/** A circle around the center (cx, cy). */
		circle (cx, cy, r, {fill = null, stroke = [0, 0, 0], lineWidth = 0.5} = {}) {
			const colors = shapeColors({fill, stroke, lineWidth}).join(" ");
			emit(`${colors} ${circlePath(Number(cx), y0(Number(cy)), r)} ${shapeEnd({fill, stroke})}`);
		},
		/** Build the file. Call it once. */
		finish () {
			if (finished) throw new Error("PDF is finished");
			finished = true;
			if (!pages.length) pages.push([]);
			return fromLatin1(fileSource({title, width, height, pages}));
		},
	};
	return doc;
}
