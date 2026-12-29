// The text of a spell as cards. `spellBlocks` makes a flat list of blocks from the entries of a spell, and `splitCards`
// spreads the blocks over as many cards as they need. The caller measures: `fits` says whether some blocks have room on a
// card. This file has no browser code, so a test can show that no word gets lost.
//
// A text is a list of runs: {text, style}, with a `style` of letters: "b" bold, "i" italic, "u" underlined, "s" struck out.
// A block is one of these. `indent` is the depth in lists.
//   {type: "text", indent, title, runs, bullet, boxed}   `title` stands before the text, in bold
//   {type: "heading", indent, runs, boxed}
//   {type: "table", indent, head: [runs], rows: [[runs]], boxed}
import {stripTags, tagDisplayText} from "../../../shared/util.js";

const STYLES = new Map([["b", "b"], ["bold", "b"], ["i", "i"], ["italic", "i"], ["note", "i"], ["u", "u"], ["s", "s"], ["strike", "s"]]);
const MAX_DEPTH = 12;
const MAX_INDENT = 3;
/** A word that is longer than this can break. */
const LONG_WORD = 24;

const add = (runs, text, style) => {
	if (!text) return;
	const last = runs.at(-1);
	if (last?.style === style) last.text += text;
	else runs.push({text, style});
};

/** The runs of a text with tags, for example "a {@b very {@i old}} oak". */
export function runsOf (str, style = "", runs = [], depth = 0) {
	const text = String(str ?? "");
	let from = 0;
	while (from < text.length) {
		const start = text.indexOf("{@", from);
		if (start < 0) break;
		let end = start + 2;
		for (let open = 1; end < text.length && open; ++end) {
			if (text.startsWith("{@", end)) open++;
			else if (text[end] === "}") open--;
		}
		add(runs, text.slice(from, start), style);
		const m = /^\{@(\w+)\s?([\s\S]*)\}$/.exec(text.slice(start, end));
		if (!m) add(runs, text.slice(start, end), style);
		else if (STYLES.has(m[1]) && depth < MAX_DEPTH) runsOf(m[2], style.includes(STYLES.get(m[1])) ? style : style + STYLES.get(m[1]), runs, depth + 1);
		else if (m[1] === "chance" && !m[2].split("|")[1]) add(runs, `${m[2].split("|")[0]} percent`, style);
		else if (m[1] === "recharge") add(runs, `(Recharge ${m[2] || 6}${m[2] && m[2] !== "6" ? "–6" : ""})`, style);
		else if (m[1] === "hit" && /^\d/.test(tagDisplayText("hit", m[2]))) add(runs, `+${tagDisplayText("hit", m[2])}`, style);
		else add(runs, stripTags(tagDisplayText(m[1], m[2])), style);
		from = end;
	}
	add(runs, text.slice(from), style);
	return runs;
}

export const runsText = runs => (runs || []).map(r => r.text).join("");

/** The words of blocks, for the tests and as the text of a cell. */
export function blocksText (blocks) {
	const textOf = b => {
		if (b.type === "table") return [b.head, ...b.rows].map(row => row.map(runsText).join(" ")).join(" ");
		return [runsText(b.title), runsText(b.runs)].filter(Boolean).join(" ");
	};
	return blocks.map(textOf).filter(Boolean).join(" ");
}

function cellRuns (cell) {
	if (cell === null || cell === undefined) return [];
	if (typeof cell !== "object") return runsOf(cell);
	if (cell.type === "cell" && cell.roll) return runsOf(cell.roll.exact !== undefined ? cell.roll.exact : `${cell.roll.min}–${cell.roll.max}`);
	const blocks = [];
	flatten(cell.type === "cell" ? cell.entry : cell, blocks, {depth: 1});
	const runs = [];
	for (const b of blocks) {
		if (runs.length) add(runs, " ", "");
		if (b.type === "table") add(runs, blocksText([b]), "");
		else for (const r of [...(b.title ? [...b.title, {text: " ", style: ""}] : []), ...b.runs]) add(runs, r.text, r.style);
	}
	return runs;
}

/** "Name." before the text that follows it. */
const titleOf = name => {
	const runs = runsOf(name);
	if (runs.length && !/[.:!?]\s*$/.test(runsText(runs))) add(runs, ".", runs.at(-1).style);
	return runs;
};
const plus = (n, sign) => `${sign && n >= 0 ? "+" : ""}${n}`;

/** The text of an entry that has no parts, or null. */
function simpleText (e) {
	switch (e.type) {
		case "abilityDc": return `${e.name || ""} save DC = 8 + your proficiency bonus + your ${(e.attributes || []).join(" or ")} modifier`.trim();
		case "abilityAttackMod": return `${e.name || ""} attack modifier = your proficiency bonus + your ${(e.attributes || []).join(" or ")} modifier`.trim();
		case "abilityGeneric": return `${e.name ? `${e.name} = ` : ""}${e.text || ""}`;
		case "bonus": return plus(e.value, true);
		case "bonusSpeed": return `${plus(e.value, true)} ft.`;
		case "dice": return (e.toRoll || []).map(d => `${d.number}d${d.faces}`).join("+");
		case "link": return e.text || "";
		case "code": return e.preformatted || "";
		case "image": return e.title || "";
		case "statblock": case "statblockInline": return `{@i ${e.name || e.tag || ""}}`;
		default: return null;
	}
}

function flatten (e, out, at) {
	const {depth = 0, indent = 0, boxed = false, title = null, bullet = false} = at;
	const inner = {depth: depth + 1, indent, boxed};
	const text = runs => {
		if (runs.length || title) out.push({type: "text", indent, title, runs, bullet, boxed});
	};
	if (e === null || e === undefined) return title && text([]);
	if (typeof e !== "object") return text(runsOf(e));
	// Data that is nested too deep is not from a book. Its words still count.
	if (depth > MAX_DEPTH) return text(runsOf(wordsOf(e)));
	if (Array.isArray(e)) return all(e, out, {...inner, title, bullet});
	const simple = simpleText(e);
	if (simple !== null) return text(runsOf(simple));
	if (e.type === "table" || e.type === "tableGroup") {
		if (title) text([]);
		if (e.type === "tableGroup") return (e.tables || []).forEach(tb => flatten({...tb, type: "table"}, out, inner));
		if (e.caption || e.name) out.push({type: "heading", indent, runs: runsOf(e.caption || e.name), boxed});
		const rows = (e.rows || []).map(row => (Array.isArray(row) ? row : row?.row || []).map(cellRuns));
		// More than one row of labels: the last one is the head, and the others are a line above it.
		const labels = e.colLabels ? [e.colLabels] : e.colLabelRows || [];
		const head = (labels.at(-1) || []).map(cellRuns);
		for (const row of labels.slice(0, -1)) {
			out.push({type: "heading", indent, runs: runsOf(row.map(c => runsText(cellRuns(c))).filter(Boolean).join(" · ")), boxed});
		}
		if (rows.length || head.length) out.push({type: "table", indent, head, rows, boxed});
		if (e.footnotes) all(e.footnotes, out, inner);
		return undefined;
	}
	if (e.type === "list") {
		if (title) text([]);
		if (e.name) out.push({type: "heading", indent, runs: runsOf(e.name), boxed});
		const plain = /no-bullets|hang/.test(String(e.style || ""));
		for (const item of e.items || []) flatten(item, out, {...inner, indent: plain ? indent : Math.min(MAX_INDENT, indent + 1), bullet: !plain});
		return undefined;
	}
	const children = [e.entry, e.entries, e.items, e.images].flatMap(x => (x === undefined || x === null ? [] : x));
	const box = boxed || /^(inset|variant|quote)/.test(String(e.type || ""));
	const own = e.name ? titleOf(e.name) : null;
	if (title && own) text([]);
	all(children, out, {...inner, boxed: box, title: own || title, bullet});
	if (e.by) {
		const by = `— ${[e.by].flat().join(", ")}${e.from ? `, ${e.from}` : ""}`;
		out.push({type: "text", indent, title: null, runs: runsOf(by), bullet: false, boxed: box});
	}
	return undefined;
}

/** The first one gets the title and the bullet. */
function all (list, out, at) {
	if (!list.length) return flatten(null, out, at);
	list.forEach((e, i) => flatten(e, out, i ? {...at, title: null, bullet: false} : at));
	return undefined;
}

function wordsOf (node, depth = 0) {
	if (typeof node === "string") return node;
	if (!node || typeof node !== "object" || depth > 60) return "";
	return Object.entries(node).filter(([key]) => key !== "type").map(([, v]) => wordsOf(v, depth + 1)).filter(Boolean).join(" ");
}

export function spellBlocks (spell) {
	const out = [];
	for (const e of [...(spell.entries || []), ...(spell.entriesHigherLevel || [])]) flatten(e, out, {});
	return out;
}

// -------------------------------------------------------------------------------------------------
// Split

/** The places where a text can break: after a space, and inside of a very long word. */
function breaksOf (text) {
	const out = [];
	for (const m of text.matchAll(/\S+\s*|\s+/g)) {
		const word = m[0].trimEnd().length;
		for (let i = LONG_WORD; i < word; i += LONG_WORD) out.push(m.index + i);
		out.push(m.index + m[0].length);
	}
	return out.filter(n => n < text.length);
}

function cutRuns (runs, n) {
	const [head, rest] = [[], []];
	let left = n;
	for (const r of runs) {
		add(head, r.text.slice(0, Math.max(0, left)), r.style);
		add(rest, r.text.slice(Math.max(0, left)), r.style);
		left -= r.text.length;
	}
	return [head, rest];
}

/** The largest number from 1 to `max` that is good, or 0. All numbers below a good one are good too. */
function largest (max, isGood) {
	let [low, high] = [0, max];
	while (low < high) {
		const mid = Math.ceil((low + high) / 2);
		if (isGood(mid)) low = mid;
		else high = mid - 1;
	}
	return low;
}

/** Cut a block so that its first part fits: [first, rest], or null. With `force`, there is always a first part if the block has two. */
function cutBlock (block, isGood, force) {
	if (block.type === "table") {
		const at = n => [{...block, rows: block.rows.slice(0, n)}, {...block, rows: block.rows.slice(n)}];
		const n = largest(block.rows.length - 1, i => isGood(at(i)[0]));
		return n ? at(n) : null;
	}
	// A long title breaks like the text after it.
	const title = block.title || [];
	const gap = title.length && block.runs.length ? 1 : 0;
	const own = runsText(title).length;
	const places = breaksOf(`${runsText(title)}${gap ? " " : ""}${runsText(block.runs)}`);
	const at = i => {
		const n = places[i - 1];
		if (n < own + gap) {
			const [a, b] = cutRuns(title, n);
			return [{...block, title: a, runs: []}, {...block, title: b, bullet: false}];
		}
		const [a, b] = cutRuns(block.runs, n - own - gap);
		return a.length ? [{...block, runs: a}, {...block, title: null, runs: b, bullet: false}] : null;
	};
	const n = largest(places.length, i => at(i) === null || isGood(at(i)[0]));
	// A title alone at the end of a card says nothing.
	if (n && at(n)) return !force && places[n - 1] <= own + gap ? null : at(n);
	return force && places.length ? at(1) || at(2) : null;
}

/** A row that is higher than a card becomes text: each cell with the label of its column. */
const rowAsText = (block, row) => row.map((runs, i) => {
	const title = block.head[i]?.length ? titleOf(runsText(block.head[i])) : null;
	return {type: "text", indent: block.indent, title, runs, bullet: false, boxed: block.boxed};
}).filter(b => b.title || b.runs.length);

/**
 * The blocks of each card. `fits(blocks, index)` says whether these blocks have room on the card with this index. A table
 * that goes on has its head again. Nothing else is on two cards, and nothing gets lost.
 */
export function splitCards (blocks, fits) {
	const cards = [];
	const todo = [...blocks];
	let card = [];
	const next = () => {
		// A heading goes with what it is for.
		const tail = [];
		while (card.length > 1 && card.at(-1).type === "heading") tail.unshift(card.pop());
		cards.push(card);
		card = [];
		todo.unshift(...tail);
	};
	while (todo.length) {
		const block = todo.shift();
		if (fits([...card, block], cards.length)) {
			card.push(block);
			continue;
		}
		const empty = card.every(b => b.type === "heading");
		const parts = cutBlock(block, part => fits([...card, part], cards.length), !card.length);
		if (parts) {
			card.push(parts[0]);
			todo.unshift(parts[1]);
			next();
		} else if (!empty) {
			todo.unshift(block);
			next();
		} else if (card.length) {
			// Below its heading there is no room for even one line. Alone it has more.
			cards.push(card);
			card = [];
			todo.unshift(block);
		} else if (block.type === "table") {
			const first = block.head.length && !block.rows.length ? rowAsText({...block, head: []}, block.head) : rowAsText(block, block.rows[0]);
			todo.unshift(...first, ...(block.rows.length > 1 ? [{...block, rows: block.rows.slice(1)}] : []));
		} else {
			// One word that is larger than a card. There is no better place for it.
			card.push(block);
			if (todo.length) next();
		}
	}
	if (card.length || !cards.length) cards.push(card);
	return cards;
}

/** The cards in rows of three and pages of nine. */
export const pagesOf = (cards, size = 9) => Array.from({length: Math.ceil(cards.length / size)}, (_, i) => cards.slice(i * size, (i + 1) * size));
