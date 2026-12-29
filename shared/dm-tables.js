// The roll tables that a DM makes: {name, lines: [{min, max, text}]}. The die has the highest number of the lines, and each
// of its results has exactly one line. The DM writes them as text with one result in each line. The form in the browser
// reads this text, and the server and the backups check the lines again.
import {ValidationError} from "./character.js";
import {DICE_LIMITS} from "./dice.js";
import {ROLL_TEXT_MAX, cutText} from "./roll-table.js";

export const DM_TABLE_LIMITS = Object.freeze({tables: 100, lines: 100, name: 80, text: ROLL_TEXT_MAX, top: DICE_LIMITS.maxFaces, bodyBytes: 200 * 1024});

/** The numbers at the start of a line: "1-3", "4", "5." or "6)". The third part is there when more than a space follows. */
const NUMBERS_RE = /^(\d{1,4})(?:\s*[-–—−]\s*(\d{1,4}))?(?:(\s*[.):](?=\s|$)|\s*[-–—−](?=\s|$)|[^\S\t]*\t)|(?=\s|$))/;
const topOf = lines => Math.max(...lines.map(l => l.max));

/** The die of a table, for example "d6". */
export const dieOf = lines => `d${topOf(lines)}`;

/**
 * What is wrong with the lines, or null: {why, ...values}. The names of `why` are the texts "rtab.wrong.<why>" of the form.
 * `line` is the place of a line, from 1.
 */
export function findProblem (lines) {
	if (lines.length > DM_TABLE_LIMITS.lines) return {why: "tooMany", n: lines.length, max: DM_TABLE_LIMITS.lines};
	for (const [i, {min, max, text}] of lines.entries()) {
		if (!text) return {why: "noText", line: i + 1};
		if (text.length > DM_TABLE_LIMITS.text) return {why: "tooLong", line: i + 1, n: text.length, max: DM_TABLE_LIMITS.text};
		if (min > max) return {why: "order", line: i + 1, from: min, to: max};
		if (min < 1) return {why: "low", line: i + 1};
		if (max > DM_TABLE_LIMITS.top) return {why: "high", line: i + 1, max: DM_TABLE_LIMITS.top};
	}
	let last = {max: 0};
	for (const line of [...lines].sort((a, b) => a.min - b.min)) {
		const next = last.max + 1;
		if (line.min < next) return {why: "overlap", n: line.min, line: lines.indexOf(last) + 1, other: lines.indexOf(line) + 1};
		if (line.min > next) return line.min === next + 1 ? {why: "gap", n: next} : {why: "gaps", from: next, to: line.min - 1};
		last = line;
	}
	return last.max < 2 ? {why: "tooFew"} : null;
}

/**
 * Reads the text of the form: {lines, numbered, problem}. Empty lines do not count. Without numbers, each line counts once.
 * A number at the start of a line can also be a part of the text ("3 wolves"). So a table has numbers when one line has a
 * range or a sign such as "1.", or when the lines count from 1 without a gap.
 */
export function readTableText (text) {
	const rows = String(text ?? "").split(/\r\n|[\n\r\u2028\u2029]/).map(x => x.trim()).filter(Boolean).map(raw => {
		const [all, from, to, sign] = NUMBERS_RE.exec(raw) || [];
		const number = v => (v === "00" ? 100 : Number(v)); // as on a d100
		return {raw, rest: raw.slice(all?.length || 0), range: from ? [number(from), number(to ?? from)] : null, marked: Boolean(to || sign)};
	});
	const marked = rows.findIndex(r => r.marked);
	const numbered = marked >= 0 || (rows.length > 0 && rows.every((r, i) => r.range?.[0] === i + 1));
	const lines = rows.map(({raw, rest, range}, i) => {
		const [min, max] = numbered && range ? range : [i + 1, i + 1];
		return {min, max, text: cutText(numbered && range ? rest : raw, Infinity)};
	});
	const without = numbered ? rows.findIndex(r => !r.range) : -1;
	const problem = without >= 0 ? {why: "noNumber", line: without + 1, other: marked + 1} : findProblem(lines);
	return {lines, numbered, problem};
}

const same = (a, b) => a.length === b.length && a.every((l, i) => l.min === b[i].min && l.max === b[i].max && l.text === b[i].text);

/** The lines as text for the form, with numbers only where they are necessary. `readTableText` gives the same lines again. */
export function tableText (lines) {
	const write = sign => lines.map(({min, max, text}) => `${min === max ? `${min}.` : `${min}-${max}${sign}`} ${text}`).join("\n");
	return [lines.map(l => l.text).join("\n"), write("")].find(text => same(readTableText(text).lines, lines)) ?? write(".");
}

/** Checks a table from a request or from a file. Throws ValidationError. */
export function parseDmTable (raw) {
	if (raw === null || typeof raw !== "object" || Array.isArray(raw)) throw new ValidationError("invalid roll table");
	const name = typeof raw.name === "string" ? cutText(raw.name, Infinity) : "";
	if (!name) throw new ValidationError("a roll table needs a name");
	if (name.length > DM_TABLE_LIMITS.name) throw new ValidationError(`the name of a roll table has at most ${DM_TABLE_LIMITS.name} characters`);
	if (!Array.isArray(raw.lines) || raw.lines.length > DM_TABLE_LIMITS.lines) {
		throw new ValidationError(`a roll table has at most ${DM_TABLE_LIMITS.lines} lines`);
	}
	const lines = raw.lines.map((l, i) => {
		const isLine = Number.isInteger(l?.min) && Number.isInteger(l.max) && typeof l.text === "string";
		if (!isLine) throw new ValidationError(`line ${i + 1} of the roll table is invalid`);
		return {min: l.min, max: l.max, text: cutText(l.text, Infinity)};
	});
	const problem = findProblem(lines);
	if (problem) throw new ValidationError(`the lines of the roll table are invalid (${problem.why}${problem.line ? `, line ${problem.line}` : ""})`);
	return {name, lines};
}
