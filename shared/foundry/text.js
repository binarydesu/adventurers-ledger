// The text of the Foundry export: 5etools entries as the HTML of an item in Foundry VTT.
// Every text goes through escapeHtml. Only the tags of this file are in the HTML.

import {stripTags, tagDisplayText} from "../util.js";
import {FIVETOOLS_PAGES, diceExpr, siteLink, tagEntry, tokenize} from "../tags.js";
import {cellsOf} from "../roll-table.js";
import {getClassFeature, getSubclassFeature} from "../engine/data-index.js";

/** How many other features the text of one feature can name. A chain in homebrew ends there. */
const NAMED_FEATURES = 60;
/** How deep tags can stand in tags, and how large a table can be. */
const MAX_NESTING = 6;
const TABLE = Object.freeze({rows: 100, columns: 12});

/** The HTML tag of a style. */
const STYLES = Object.freeze({
	__proto__: null,
	b: "strong", bold: "strong", i: "em", italic: "em", note: "em", u: "u", s: "s", strike: "s", sup: "sup", sub: "sub",
});
const DICE = new Set(["dice", "damage", "autodice"]);

/** Escape text for an HTML field of Foundry. */
export function escapeHtml (text) {
	return String(text ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
}

/** Plain text to HTML: one paragraph per line, so that the importer gets the same lines back. */
export function textToHtml (text) {
	const s = String(text ?? "").replace(/\r/g, "");
	return s ? s.split("\n").map(line => `<p>${escapeHtml(line)}</p>`).join("") : "";
}

const plain = s => stripTags(String(s)).replace(/\s+/g, " ");

/**
 * A text with tags as HTML: bold and italic text, dice that Foundry rolls at a click, and links to the 5etools website of
 * the user. `site`: {base, official(source)}, or null for no links. Homebrew has no link, because the website does not know it.
 */
export function richText (str, site = null, depth = 0) {
	const text = String(str ?? "");
	if (!text.includes("{@") || depth > MAX_NESTING) return escapeHtml(plain(text));
	return tokenize(text).map(token => {
		const found = /^\{@(\w+)\s?([\s\S]*)\}$/.exec(token);
		if (!found) return escapeHtml(plain(token));
		const [, tag, body] = found;
		if (STYLES[tag]) return `<${STYLES[tag]}>${richText(body, site, depth + 1)}</${STYLES[tag]}>`;
		const label = escapeHtml(plain(token));
		if (DICE.has(tag)) {
			const expression = diceExpr(body.split("|")[0]);
			// Foundry ends the name of a roll at the first "}".
			return expression ? `[[/r ${expression}]]${/[[\]{}]/.test(label) ? "" : `{${label}}`}` : label;
		}
		const page = FIVETOOLS_PAGES[tag];
		if (!site || !page) return label;
		const entry = tagEntry(tag, body);
		const href = site.official(entry.source) ? siteLink(site.base, page, entry) : null;
		return href ? `<a href="${escapeHtml(href)}">${escapeHtml(plain(tagDisplayText(tag, body)))}</a>` : label;
	}).join("");
}

/** The text of a cell of a table. A cell can be a text, a number, or an object with the range of a roll. */
function cellText (cell) {
	if (cell === null || typeof cell !== "object") return String(cell ?? "");
	const {roll, entry} = cell;
	if (roll) return roll.exact !== undefined ? String(roll.exact) : `${roll.min ?? ""}–${roll.max ?? ""}`;
	if (typeof entry === "string") return entry;
	return Array.isArray(cell.entries) ? cell.entries.filter(e => typeof e === "string").join(" ") : "";
}

/** A list as HTML, or "" for one without items. `text` turns the text of an entry into HTML. */
function listHtml ({items}, text) {
	const rows = (Array.isArray(items) ? items : []).slice(0, 40).map(item => {
		if (typeof item === "string") return text(item);
		const parts = [item?.entry, ...(Array.isArray(item?.entries) ? item.entries : [])].filter(part => typeof part === "string");
		return `${item?.name ? `<strong>${text(item.name)}</strong> ` : ""}${parts.map(text).join(" ")}`;
	}).filter(Boolean);
	return rows.length ? `<ul>${rows.map(row => `<li>${row}</li>`).join("")}</ul>` : "";
}

/** A table as HTML, or "" for one without rows. */
function tableHtml ({caption, colLabels, rows}, text) {
	const line = (cells, tag) => `<tr>${cells.slice(0, TABLE.columns).map(c => `<${tag}>${text(cellText(c))}</${tag}>`).join("")}</tr>`;
	const lines = (Array.isArray(rows) ? rows : []).slice(0, TABLE.rows).map(cellsOf).filter(cells => cells.length);
	if (!lines.length) return "";
	const title = caption ? `<caption>${text(caption)}</caption>` : "";
	const head = Array.isArray(colLabels) ? `<thead>${line(colLabels, "th")}</thead>` : "";
	return `<table>${title}${head}<tbody>${lines.map(cells => line(cells, "td")).join("")}</tbody></table>`;
}

/** The name of a block. The name of an item of a list ends with a period, and its text follows in the same line. */
function nameHtml ({type, name, entry}, text) {
	if (type !== "item") return `<p><strong>${text(name)}</strong></p>`;
	const title = text(String(name).replace(/[.:]\s*$/, ""));
	return `<p><strong>${title}.</strong> ${typeof entry === "string" ? text(entry) : ""}</p>`;
}

/**
 * 5etools entries to HTML. Images are left out. With `idx`, the text of a class or subclass feature that the entries name
 * is there too, each one once. A block that lets the player choose has none of its features: the chosen ones have their
 * own item. The HTML ends after the last block that fits into `max` characters.
 */
export function entriesToHtml (entries, max, idx = null, site = null) {
	const told = new Set(); // The named features that are in the text already.
	let choosing = 0;
	let len = 0;
	const out = [];
	/** Add a block. One that is too long ends the text, and its beginning stays as plain text. */
	const push = (html, words = null) => {
		if (!html || len >= max) return;
		if (len + html.length <= max) {
			out.push(html);
			len += html.length;
			return;
		}
		const rest = words === null ? "" : plain(words).trim().slice(0, Math.max(0, Math.floor((max - len) / 6)));
		if (rest) out.push(`<p>${escapeHtml(rest)}…</p>`);
		len = max;
	};
	const text = s => richText(s, site).trim();
	const walk = (node, depth) => {
		if (len >= max || node == null || depth > 6) return;
		if (typeof node === "string") {
			const t = text(node);
			if (t) push(`<p>${t}</p>`, node);
			return;
		}
		if (Array.isArray(node)) {
			node.forEach(n => walk(n, depth + 1));
			return;
		}
		if (typeof node !== "object") return;
		if (node.type === "list") return push(listHtml(node, text));
		if (node.type === "table") return push(tableHtml(node, text));
		if (["refClassFeature", "refSubclassFeature"].includes(node.type)) {
			if (!idx || choosing || told.size >= NAMED_FEATURES) return;
			const feature = node.type === "refClassFeature" ? getClassFeature(idx, node.classFeature) : getSubclassFeature(idx, node.subclassFeature);
			if (!feature || feature.entries === entries || told.has(feature)) return;
			told.add(feature);
			walk({name: feature.name, entries: feature.entries}, Math.min(depth, 3));
			return;
		}
		if (["image", "gallery", "refOptionalfeature", "statblock", "statblockInline"].includes(node.type)) return;
		if (node.name) push(nameHtml(node, text));
		if (node.type === "options") ++choosing;
		walk(node.type === "item" && typeof node.entry === "string" ? node.entries : (node.entries ?? node.entry), depth + 1);
		if (node.type === "options") --choosing;
	};
	walk(entries, 0);
	return out.join("");
}
