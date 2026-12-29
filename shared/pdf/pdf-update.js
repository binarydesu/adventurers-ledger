// Changes an open PDF without a new version of the whole file. The update stands after the old bytes: the changed and the
// new objects, and a cross-reference section of the same kind as the last one of the file.
import {fromLatin1, serialize} from "./pdf-syntax.js";

/** The numbers in runs without a gap: [[4, 5, 6], [9]]. */
function runsOf (numbers) {
	const runs = [];
	for (const n of numbers) {
		const last = runs.at(-1);
		if (last && n === last[0] + last.length) last.push(n);
		else runs.push([n]);
	}
	return runs;
}

/** `pdf` comes from `openPdf`. */
export class PdfUpdate {
	#pdf;
	#next;
	#changed = new Map(); // Object number -> new dictionary.
	#added = new Map(); // New object number -> source text.

	constructor (pdf) {
		this.#pdf = pdf;
		this.#next = Math.max(pdf.maxNumber + 1, Number(pdf.trailer.get("Size")) || 0);
	}

	/** The dictionary of an object. What you change in it goes into the update. */
	edit (number) {
		if (!this.#changed.has(number)) this.#changed.set(number, new Map(this.#pdf.get(number).value));
		return this.#changed.get(number);
	}

	/** Add an object with this source. Returns its number. */
	add (source) {
		const number = this.#next++;
		this.#added.set(number, source);
		return number;
	}

	/** The new file. `bytes` is the file that `pdf` comes from. */
	apply (bytes) {
		const base = this.#pdf.source.length;
		const offsets = new Map(); // Object number -> {offset, generation}.
		let tail = "\n";
		const write = (number, generation, body) => {
			offsets.set(number, {offset: base + tail.length, generation});
			tail += `${number} ${generation} obj\n${body}\nendobj\n`;
		};
		for (const [number, dict] of this.#changed) write(number, this.#pdf.generation(number), serialize(dict));
		for (const [number, body] of this.#added) write(number, 0, body);

		const xrefAt = base + tail.length;
		tail += this.#pdf.xrefIsStream ? this.#tableStream(offsets, xrefAt) : this.#table(offsets);
		tail += `startxref\n${xrefAt}\n%%EOF\n`;
		const out = new Uint8Array(base + tail.length);
		out.set(bytes);
		out.set(fromLatin1(tail), base);
		return out;
	}

	/** What the new trailer takes from the old one. */
	#trailerEntries () {
		const {trailer, startxref} = this.#pdf;
		const kept = ["Root", "Info", "ID"].filter(k => trailer.has(k)).map(k => `/${k} ${serialize(trailer.get(k))}`).join(" ");
		return `/Size ${this.#next} ${kept} /Prev ${startxref}`;
	}

	#table (offsets) {
		let out = "xref\n";
		for (const run of runsOf([...offsets.keys()].sort((a, b) => a - b))) {
			out += `${run[0]} ${run.length}\n`;
			for (const n of run) {
				const {offset, generation} = offsets.get(n);
				out += `${String(offset).padStart(10, "0")} ${String(generation).padStart(5, "0")} n \n`;
			}
		}
		return `${out}trailer\n<< ${this.#trailerEntries()} >>\n`;
	}

	/** The table as a stream. It is an object too, so it has an entry for itself. */
	#tableStream (offsets, xrefAt) {
		const xrefNumber = this.#next++;
		const all = new Map(offsets).set(xrefNumber, {offset: xrefAt, generation: 0});
		const numbers = [...all.keys()].sort((a, b) => a - b);
		const rows = numbers.map(n => {
			const {offset, generation} = all.get(n);
			const offsetBytes = [24, 16, 8, 0].map(shift => (offset >>> shift) & 255);
			return String.fromCharCode(1, ...offsetBytes, (generation >> 8) & 255, generation & 255);
		});
		const data = rows.join("");
		const index = runsOf(numbers).map(run => `${run[0]} ${run.length}`).join(" ");
		const dict = `<< /Type /XRef ${this.#trailerEntries()} /W [1 4 2] /Index [${index}] /Length ${data.length} >>`;
		return `${xrefNumber} 0 obj\n${dict}\nstream\n${data}\nendstream\nendobj\n`;
	}
}
