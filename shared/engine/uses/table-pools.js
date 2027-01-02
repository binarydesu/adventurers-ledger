// Pools whose number stands in a table: "The Moss Dice table shows the number of these dice. You regain all expended Moss
// Dice when you finish a long rest." The table can also stand in another feature of the same class or subclass.
import {allTexts, sentences} from "../feature-text.js";
import {lc, stripTags} from "../../util.js";

const MAX_DEPTH = 8;
const NAME = "([a-z' ]{3,30} (?:dice|points|charges))";
const COMES_BACK = new RegExp(`\\byou regain all (?:of )?(?:your )?(?:expended |spent )?${NAME} `
	+ "(?:when you finish|at the end of|after) an? ((?:short or long|long or short|short|long) rest)");
const LEVEL = /^(?:[a-z' -]+ )?level$/;
const COUNT = /^(?:number|amount|dice|points|charges)$/;
const plain = text => lc(stripTags(String(text ?? ""))).trim();

function tablesIn (node, out = [], depth = 0) {
	if (!node || typeof node !== "object" || depth > MAX_DEPTH) return out;
	if (node.type === "table") out.push(node);
	else for (const child of Object.values(node)) tablesIn(child, out, depth + 1);
	return out;
}

/** The numbers of a pool in a table as [[level, count]], or null for a table about something else. */
function stepsOf ({caption, colLabels, rows}, label) {
	if (!Array.isArray(colLabels) || !Array.isArray(rows)) return null;
	const heads = colLabels.map(plain);
	const isAbout = plain(caption).includes(label);
	const at = heads.findIndex((head, i) => i && (head === label || (isAbout && COUNT.test(head))));
	if (!LEVEL.test(heads[0] || "") || at < 0) return null;
	const steps = rows.filter(Array.isArray).map(row => [parseInt(plain(row[0]), 10), Number(plain(row[at]))]);
	return steps.length && steps.every(([level, count]) => level > 0 && Number.isInteger(count)) ? steps : null;
}

const known = new WeakMap();
/** The pool that a feature names with its rest, as {label: "moss dice", recharge}, or null. */
export function poolOf (entries) {
	if (!Array.isArray(entries)) return null;
	if (!known.has(entries)) {
		const isPossible = JSON.stringify(entries).includes(" regain all ");
		const lines = isPossible ? allTexts(entries).flatMap(sentences) : [];
		const [, label, rest] = lines.map(line => COMES_BACK.exec(lc(line).replace(/[’‘]/g, "'"))).find(Boolean) || [];
		known.set(entries, label ? {label, recharge: /short/.test(rest) ? "short" : "long"} : null);
	}
	return known.get(entries);
}

/** The pool of a feature as {count, steps, recharge, label}, or null. `others` are the entries of the other features of its class. */
export function tablePool (entries, others = []) {
	const pool = poolOf(entries);
	if (!pool) return null;
	for (const tables of [tablesIn(entries), others.flatMap(other => tablesIn(other))]) {
		const steps = tables.map(table => stepsOf(table, pool.label)).find(Boolean);
		if (steps) return {count: steps[0][1], steps: steps.slice(1), ...pool};
	}
	return null;
}
