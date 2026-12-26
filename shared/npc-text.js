// The texts of an NPC in the form. The stat block keeps the entries of 5etools, with their tags. The form shows them as
// plain lines: a tag is its text in square brackets, "- " starts an item of a list, and "| a | b |" is a row of a table.
// `links` keeps the tag behind each text in brackets, so a word that the DM leaves alone keeps its link or its roll.
import {parseDice} from "./dice.js";
import {stripTags} from "./util.js";

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const oneLine = s => s.replace(/\s+/g, " ").trim();

/** A text in parts: plain text and whole tags, also with tags inside a tag. */
function split (str) {
	const parts = [];
	let depth = 0;
	let from = 0;
	for (let i = 0; i < str.length; i++) {
		if (str[i] === "{" && str[i + 1] === "@") {
			if (!depth && i > from) parts.push(str.slice(from, i));
			if (!depth) from = i;
			depth++;
		} else if (str[i] === "}" && depth && !--depth) {
			parts.push(str.slice(from, i + 1));
			from = i + 1;
		}
	}
	if (from < str.length) parts.push(str.slice(from));
	return parts;
}

/** The text of a tag as the stat block shows it. */
const labelOf = tag => (/^\{@hit \d+\}$/.test(tag) ? `+${tag.slice(6, -1)}` : oneLine(stripTags(tag).replace(/[[\]]/g, "")) || /^\{@(\w*)/.exec(tag)[1]);

function lineOf (str, links) {
	return oneLine(split(String(str)).map(part => {
		if (!part.startsWith("{@") || !part.endsWith("}")) return part;
		const label = labelOf(part);
		links.push([label, part]);
		return `[${label}]${/\s$/.test(stripTags(part)) ? " " : ""}`;
	}).join(""));
}

/** The lines of one entry. */
function linesOf (node, links) {
	if (typeof node === "string" || typeof node === "number") return [lineOf(node, links)];
	if (Array.isArray(node)) return node.flatMap(x => linesOf(x, links));
	if (!isObj(node)) return [];
	if (node.type === "list") {
		return (node.items || []).flatMap(item => linesOf(item, links).map((line, i, all) => (line.startsWith("- ") ? line : i ? null : `- ${all.filter(x => !x.startsWith("- ")).join(" ")}`))).filter(Boolean);
	}
	if (node.type === "table") {
		const row = cells => `| ${(Array.isArray(cells) ? cells : []).map(c => linesOf(c, links).join(" ").replace(/\|/g, "/")).join(" | ")} |`;
		return [...(node.caption ? linesOf(`{@b ${node.caption}}`, links) : []), ...(node.colLabels ? [row(node.colLabels)] : []), ...(node.rows || []).map(row)];
	}
	const lines = linesOf([node.entries, node.items, node.entry].filter(x => x != null), links);
	if (!node.name) return lines;
	const name = lineOf(`{@b ${/[.:!?]$/.test(node.name) ? node.name : `${node.name}.`}}`, links);
	return [[name, lines[0]].filter(Boolean).join(" "), ...lines.slice(1)];
}

/** Entries of a stat block for a text field: {text, links}. `links` is a list of [text in brackets, tag]. */
export function entriesToText (entries) {
	const links = [];
	return {text: linesOf(entries ?? [], links).filter(Boolean).join("\n"), links};
}

/** Dice, a bonus and a DC that the DM types in brackets also get their tag, so they can be rolled. */
function typedTag (label) {
	if (/^DC \d{1,2}$/i.test(label)) return `{@dc ${label.slice(3)}}`;
	if (/^[+−-]\d{1,2}$/.test(label)) return `{@hit ${Number(label.replace("−", "-"))}}`;
	try {
		return parseDice(label).some(term => term.type === "dice") ? `{@damage ${label}}` : null;
	} catch {
		return null;
	}
}

/** The text of a field as entries. The way back of entriesToText. */
export function textToEntries (text, links = []) {
	const tags = new Map();
	for (const [label, tag] of links) tags.set(label, [...(tags.get(label) || []), tag]);
	const used = new Map();
	const inline = line => line.replace(/\[([^[\]]+)\]/g, (whole, label) => {
		const known = tags.get(label);
		if (!known) return typedTag(label) ?? whole;
		// Two tags can have the same text, for example a spell of two books. They keep their order.
		const n = used.get(label) || 0;
		used.set(label, n + 1);
		return known[Math.min(n, known.length - 1)];
	}).replace(/(\{@(?:h|hom)\}) /g, "$1");
	const out = [];
	for (const raw of String(text).split("\n")) {
		const line = oneLine(raw);
		if (!line) continue;
		const last = out.at(-1);
		if (/^[-•*] /.test(line)) {
			const item = inline(line.slice(2));
			if (last?.type === "list") last.items.push(item);
			else out.push({type: "list", items: [item]});
		} else if (/^\|.*\|$/.test(line) && line.length > 1) {
			const cells = line.slice(1, -1).split("|").map(c => inline(c.trim()));
			if (last?.type === "table") last.rows.push(cells);
			else out.push({type: "table", colLabels: cells, rows: []});
		} else out.push(inline(line));
	}
	return out;
}
