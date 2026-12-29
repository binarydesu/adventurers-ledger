// The text of the Foundry export: 5etools entries as the HTML of an item in Foundry VTT.
// Every text goes through escapeHtml. Only the tags of this file are in the HTML.

import {stripTags, tagDisplayText, parseUid} from "../util.js";
import {DEFAULT_SOURCE, FIVETOOLS_PAGES, diceExpr, siteLink, tokenize} from "../tags.js";
import {cellsOf} from "../roll-table.js";
import {getClassFeature, getSubclassFeature} from "../engine/data-index.js";

/** How many other features the text of one feature can name. A chain in homebrew ends there. */
const NAMED_FEATURES = 60;
/** How deep tags can stand in tags, and how large a table can be. */
const MAX_NESTING = 6;
const TABLE = Object.freeze({rows: 100, columns: 12});

const STYLES = Object.freeze({__proto__: null, b: "strong", bold: "strong", i: "em", italic: "em", note: "em", u: "u", s: "s", strike: "s", sup: "sup", sub: "sub"});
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
		const {name, source} = parseUid(body, DEFAULT_SOURCE[tag] || "PHB");
		const href = site.official(source) ? siteLink(site.base, page, name, source) : null;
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
		if (len >= max) return;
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
		if (node.type === "list") {
			const rows = (Array.isArray(node.items) ? node.items : []).slice(0, 40).map(it => {
				if (typeof it === "string") return text(it);
				const body = [];
				for (const part of [it?.entry, ...(Array.isArray(it?.entries) ? it.entries : [])]) if (typeof part === "string") body.push(text(part));
				return `${it?.name ? `<strong>${text(it.name)}</strong> ` : ""}${body.join(" ")}`;
			}).filter(Boolean);
			if (rows.length) push(`<ul>${rows.map(r => `<li>${r}</li>`).join("")}</ul>`);
			return;
		}
		if (node.type === "table") {
			const line = (cells, tag) => `<tr>${cells.slice(0, TABLE.columns).map(c => `<${tag}>${text(cellText(c))}</${tag}>`).join("")}</tr>`;
			const rows = (Array.isArray(node.rows) ? node.rows : []).slice(0, TABLE.rows).map(cellsOf).filter(r => r.length);
			const head = Array.isArray(node.colLabels) ? `<thead>${line(node.colLabels, "th")}</thead>` : "";
			if (rows.length) push(`<table>${node.caption ? `<caption>${text(node.caption)}</caption>` : ""}${head}<tbody>${rows.map(r => line(r, "td")).join("")}</tbody></table>`);
			return;
		}
		if (["refClassFeature", "refSubclassFeature"].includes(node.type)) {
			if (!idx || choosing || told.size >= NAMED_FEATURES) return;
			const feature = node.type === "refClassFeature" ? getClassFeature(idx, node.classFeature) : getSubclassFeature(idx, node.subclassFeature);
			if (!feature || feature.entries === entries || told.has(feature)) return;
			told.add(feature);
			walk({name: feature.name, entries: feature.entries}, Math.min(depth, 3));
			return;
		}
		if (["image", "gallery", "refOptionalfeature", "statblock", "statblockInline"].includes(node.type)) return;
		if (node.name && node.type !== "item") push(`<p><strong>${text(node.name)}</strong></p>`);
		else if (node.name) push(`<p><strong>${text(String(node.name).replace(/[.:]\s*$/, ""))}.</strong> ${typeof node.entry === "string" ? text(node.entry) : ""}</p>`);
		if (node.type === "options") ++choosing;
		walk(node.type === "item" && typeof node.entry === "string" ? node.entries : (node.entries ?? node.entry), depth + 1);
		if (node.type === "options") --choosing;
	};
	walk(entries, 0);
	return out.join("");
}
