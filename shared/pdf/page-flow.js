// Text columns on the pages of a PDF: headings and paragraphs from top to bottom, and a new page when a column is full.
import {winAnsi, measure} from "./pdf.js";

export const INK = [0.1, 0.1, 0.12];
export const MUTED = [0.42, 0.42, 0.46];
export const ACCENT = [0.5, 0.1, 0.1];
export const RULE = [0.7, 0.66, 0.6];

const LINE_HEIGHT = 1.25; // of the font size
const BASELINE = 0.25; // from the bottom of the line, of the font size

/** The pages of a document with one margin. `truncated` says that text is missing, because the document has its most pages. */
export class Pages {
	constructor (doc, margin) {
		this.doc = doc;
		this.margin = margin;
		this.width = doc.width - margin * 2;
		this.bottom = doc.height - margin - 8;
		this.truncated = false;
	}

	/** A column on the last page. */
	flow (left, width, y) {
		return new Flow(this, left, width, y);
	}
}

/** `y` is the bottom of the last line. On overflow the column moves to a new page and takes the full width. */
class Flow {
	constructor (pages, left, width, y) {
		Object.assign(this, {pages, doc: pages.doc, left, width, y, page: pages.doc.pageCount - 1});
	}

	/** Make room for a height. False: there is no room any more, so draw nothing. */
	ensure (height) {
		const {pages, doc} = this;
		if (pages.truncated) return false;
		if (this.page !== doc.pageCount - 1) return false; // Another flow already moved on. Stay safe and stop.
		if (this.y + height <= pages.bottom) return true;
		if (!doc.addPage()) {
			pages.truncated = true;
			return false;
		}
		this.page = doc.pageCount - 1;
		this.left = pages.margin;
		this.width = pages.width;
		this.y = pages.margin;
		return true;
	}

	heading (text, size = 11) {
		if (!this.ensure(size + 22)) return;
		this.y += size;
		this.doc.text(this.left, this.y, text, {font: "bold", size, color: ACCENT});
		this.y += 3;
		this.doc.line(this.left, this.y, this.left + this.width, this.y, {width: 0.6, color: RULE});
		this.y += 5;
	}

	/** A paragraph with line breaks. `gap` is the room below it. */
	para (text, {font = "regular", size = 9, color = INK, indent = 0, gap = 2, max = 2000} = {}) {
		const height = size * LINE_HEIGHT;
		for (const line of this.doc.wrap(winAnsi(text, max, true), font, size, this.width - indent)) {
			if (!this.ensure(height)) return;
			this.y += height;
			if (line) this.doc.text(this.left + indent, this.y - size * BASELINE, line, {font, size, color});
		}
		this.y += gap;
	}

	/** A bold label with the text beside it. What does not fit there goes below, at the full width. Without a text: nothing. */
	labeled (label, text) {
		const size = 9;
		const body = winAnsi(text, 1500);
		if (!body) return;
		const start = `${winAnsi(label, 60)}: `;
		const startWidth = measure(start, "bold", size);
		const [beside = "", ...below] = this.doc.wrap(body, "regular", size, this.width - startWidth);
		const height = size * LINE_HEIGHT;
		if (!this.ensure(height)) return;
		this.y += height;
		const baseline = this.y - size * BASELINE;
		this.doc.text(this.left, baseline, start, {font: "bold", size, color: INK});
		this.doc.text(this.left + startWidth, baseline, beside, {size, color: INK});
		const rest = below.join(" ");
		if (rest) this.para(rest, {size, gap: 0});
		this.y += 2;
	}
}
