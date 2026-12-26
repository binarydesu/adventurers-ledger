// A roll table: a table with a die in the head of its first column. The app rolls the die and finds the line. The
// entries come from the 5etools data or from homebrew, so a table that this file does not understand gives null.
import {DICE_LIMITS, parseDice} from "./dice.js";
import {stripTags} from "./util.js";

export const ROLL_TEXT_MAX = 300;
const MAX_LINES = 200;

// Characters that do not show, or that change the direction of the text. A backup does not take them.
const UNSEEN_RE = /[\s\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g;

/** The text in one line, cut at a word when it is longer than the limit. */
export function cutText (text, max = ROLL_TEXT_MAX) {
	const line = String(text ?? "").replace(UNSEEN_RE, " ").trim();
	return line.length <= max ? line : `${line.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

/** The die in the head of a column, for example "d100", "1d8 + 1" or "{@dice 1d22|Card}": {expression, name}, or null. */
function readDie (label) {
	if (typeof label !== "string") return null;
	const [, tag] = /^\{@dice ([^{}]+)\}$/.exec(label.trim()) || [];
	const [text, name] = tag ? tag.split("|") : [label.trim()];
	const expression = text.replace(/\s+/g, "").replace(/−/g, "-");
	if (!/d/i.test(expression) || expression.length > DICE_LIMITS.maxLength) return null;
	try {
		let [min, max] = [0, 0];
		for (const {type, sign, value, count, faces, keep} of parseDice(expression)) {
			const [low, high] = type === "const" ? [value, value] : [keep?.n ?? count, (keep?.n ?? count) * faces];
			min += sign < 0 ? -high : low;
			max += sign < 0 ? -low : high;
		}
		return {expression: expression.toLowerCase(), name: name || text, min, max};
	} catch {
		return null;
	}
}

/** The numbers of the first cell of a line: [min, max], or null. "00" is 100. A dash is a line that no roll gives: []. */
function readRange (cell, die) {
	const number = v => (/^0+$/.test(v) && die.max === 100 ? 100 : Number(v));
	if (cell?.type === "cell") {
		const {exact, min, max} = cell.roll || {};
		const [low, high] = exact != null ? [exact, exact] : [min, max];
		if (!Number.isInteger(low) || !Number.isInteger(high)) return null;
		return [exact === 0 ? number("0") : low, high === 0 ? number("0") : high];
	}
	const text = typeof cell === "number" ? String(cell) : stripTags(cell).replace(/\s+/g, "");
	if (text === "—") return [];
	const [, from, to, more] = /^(\d{1,4})(?:[-–—−](\d{1,4})|(\+))?$/.exec(text) || [];
	if (!from) return null;
	return [number(from), more ? Infinity : number(to ?? from)];
}

/** All text of a cell in one line. */
function plainText (node) {
	if (typeof node === "string") return stripTags(node);
	if (typeof node === "number") return String(node);
	if (Array.isArray(node)) return node.map(plainText).filter(Boolean).join(" ");
	if (!node || typeof node !== "object") return "";
	const body = plainText(node.entries ?? node.items ?? node.entry);
	const name = typeof node.name === "string" ? stripTags(node.name).replace(/[.:]\s*$/, "") : "";
	return name && body ? `${name}: ${body}` : name || body;
}

/** The cells of a line of a table. */
export const cellsOf = row => (Array.isArray(row) ? row : Array.isArray(row?.row) ? row.row : []);

/**
 * A table of the data as a roll table: {expression, die, lines: [{min, max, text}]}, with one line for each row. A row that
 * no roll gives has null for its line. The answer is null when the first column has no die, or when a result of the die
 * has no line or more than one.
 */
export function readRollTable (table) {
	const die = readDie(table?.colLabels?.[0]);
	const rows = Array.isArray(table?.rows) ? table.rows.map(cellsOf) : [];
	if (!die || !rows.length || rows.length > MAX_LINES) return null;
	const lines = [];
	for (const [first, ...rest] of rows) {
		const range = readRange(first, die);
		if (!range || range[0] > range[1]) return null;
		const [min, max] = range;
		lines.push(min == null ? null : {min, max: Math.min(max, die.max), text: cutText(rest.map(plainText).filter(Boolean).join(" · "))});
	}
	let next = die.min;
	for (const {min, max} of lines.filter(Boolean).sort((a, b) => a.min - b.min)) {
		if (min !== next || max < min) return null;
		next = max + 1;
	}
	return next === die.max + 1 ? {expression: die.expression, die: die.name, lines} : null;
}

/** The place of the line with this result, or -1. The lines can come from anybody. */
export const lineAt = (lines, total) => (Array.isArray(lines) ? lines.slice(0, MAX_LINES).findIndex(l => l && l.min <= total && total <= l.max) : -1);

/** The text of the line with this result, or null. */
export function lineText (lines, total) {
	const text = lines?.[lineAt(lines, total)]?.text;
	return typeof text === "string" ? cutText(text) || null : null;
}
