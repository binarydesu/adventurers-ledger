// Turns the Markdown of the source into entries of the 5etools format: paragraphs, lists, tables and parts with a name.
// The marks for dice, spells and conditions come later, see marks.mjs.

const BLANK = /^\s*$/;
const HEADING = /^#{1,6}\s*(.+?)\s*$/;
const BULLET = /^\s*[*-]\s+(.*)$/;
const TABLE = /^\s*\|(.*)\|?\s*$/;
const RULE = /^\s*\|?[\s:|-]+\|?\s*$/;
const CAPTION = /^(?:\**Table: (.+?)\**|\**([^*]+?) \(table\)\**)$/;
/** "**Name.** Text", with one of the many ways to write the stars. */
const NAMED = /^(?:\*\*\*|\*\*_|\*\*)([^*_]+?)[.:]?(?:_\*\*\*?|\*\*\*|\*\*)[.:]?\s+(.*)$/;

const titleOf = line => line.match(HEADING)[1].replace(/\*/g, "");
const cells = line => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(c => c.trim());

function kindOf (line) {
	if (BLANK.test(line)) return "blank";
	if (TABLE.test(line)) return "table";
	if (CAPTION.test(line.replace(/^#+\s*/, ""))) return "caption";
	if (HEADING.test(line)) return "heading";
	if (BULLET.test(line)) return "bullet";
	return "text";
}

function tableOf (lines, caption) {
	const rows = lines.filter(line => !RULE.test(line)).map(cells);
	const [colLabels, ...body] = rows;
	// In a table of one line, the text behind it looks like one more cell.
	const rest = body.at(-1)?.splice(colLabels.length).filter(Boolean) || [];
	return [{type: "table", ...(caption ? {caption} : {}), colLabels, rows: body}, ...rest];
}

/** An item of a list. "**Name.** Text" keeps its name. */
function itemOf (text) {
	const named = text.match(NAMED);
	return named ? {type: "item", name: named[1], entries: [named[2]]} : text;
}

function listOf (lines) {
	const items = lines.map(line => itemOf(line.match(BULLET)[1]));
	const named = items.every(item => typeof item === "object");
	return {type: "list", ...(named ? {style: "list-hang-notitle"} : {}), items};
}

/** The lines that belong together, as [{kind, lines}]. */
function blocksOf (text) {
	const blocks = [];
	for (const raw of text.replace(/\r/g, "").split("\n")) {
		const line = raw.replace(/^\s*>\s?/, "").trimEnd();
		const kind = kindOf(line);
		if (kind === "blank") continue;
		const last = blocks.at(-1);
		if (last?.kind === kind && (kind === "table" || kind === "bullet")) last.lines.push(line);
		else blocks.push({kind, lines: [line]});
	}
	return blocks;
}

/** The entries of a text. A heading starts a part with a name, which goes on until the next heading. */
export function entriesOf (text) {
	const top = [];
	let here = top;
	let caption = null;
	const blocks = blocksOf(text || "");
	for (const [i, {kind, lines}] of blocks.entries()) {
		if (kind === "caption") {
			const found = lines[0].replace(/^#+\s*/, "").match(CAPTION);
			caption = found[1] || found[2];
			continue;
		}
		if (kind === "heading" && blocks[i + 1]?.kind === "table") {
			// The name of a table, and no part of its own.
			caption = titleOf(lines[0]);
			continue;
		}
		if (kind === "heading") {
			here = [];
			top.push({type: "entries", name: titleOf(lines[0]), entries: here});
		} else if (kind === "table") {
			here.push(...tableOf(lines, caption));
		} else if (kind === "bullet") {
			here.push(listOf(lines));
		} else {
			const named = lines[0].match(NAMED);
			here.push(named ? {type: "entries", name: named[1], entries: [named[2]]} : lines[0].trim());
		}
		caption = null;
	}
	return top;
}

/**
 * The parts of a text by their name, such as the single options of a feature: Map from the name to its entries. The
 * lines before the first name are under "".
 */
export function partsOf (text) {
	const parts = new Map([["", []]]);
	let name = "";
	for (const entry of entriesOf(text)) {
		if (entry?.type === "entries") {
			name = entry.name;
			parts.set(name, [...entry.entries]);
		} else {
			parts.get(name).push(entry);
		}
	}
	return parts;
}
