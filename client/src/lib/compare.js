// The rows of the comparison window: what belongs together stands in one line.
import {getClassFeature, getSubclassFeature} from "../../../shared/engine/data-index.js";
import {lc} from "../../../shared/util.js";

/** "Fiendish Legacy (Abyssal)" and "Fiendish Legacy (Chthonic)" are the same trait of two variants. */
const traitKey = name => lc(name).replace(/\s*\([^)]*\)\s*$/, "").replace(/;.*$/, "").trim();

function features (refs, find) {
	const out = [];
	for (const ref of refs || []) {
		const f = find(typeof ref === "string" ? ref : ref?.classFeature || ref?.subclassFeature);
		if (f) out.push(f);
	}
	return out;
}

/** [{key, title: {level} | {name} | {text: true}, entries}] of one entry. */
export function partsOf (idx, kind, ent) {
	if (!ent) return [];
	if (kind === "subclass" || kind === "class") {
		const list = kind === "class"
			? features(ent.classFeatures, ref => getClassFeature(idx, ref))
			: features(ent.subclassFeatures, ref => getSubclassFeature(idx, ref));
		const levels = new Map();
		for (const f of list) {
			if (!levels.has(f.level)) levels.set(f.level, []);
			levels.get(f.level).push({type: "entries", name: f.name, entries: f.entries || []});
		}
		return [...levels].map(([level, entries]) => ({key: `level:${level}`, title: {level}, order: Number(level) || 0, entries}));
	}
	const parts = [];
	const text = [];
	for (const e of ent.entries || []) {
		if (e && typeof e === "object" && e.name && Array.isArray(e.entries)) {
			parts.push({key: `trait:${traitKey(e.name)}`, title: {name: e.name}, entries: e.entries});
		}
		else text.push(e);
	}
	if (ent.entriesHigherLevel) text.push(...ent.entriesHigherLevel);
	return text.length ? [{key: "text", title: {text: true}, entries: text}, ...parts] : parts;
}

/**
 * columns: [{facts: [[label, text]], parts}]. Returns {facts, parts}: rows of {key, title, cells, equal}, one cell per
 * column. A cell is null when the entry has nothing there. `equal` is true when all columns say the same.
 */
export function compareRows (columns) {
	const collect = (listOf, keyOf, titleOf, cellOf) => {
		const rows = new Map();
		columns.forEach((c, i) => listOf(c).forEach(x => {
			const key = keyOf(x);
			if (!rows.has(key)) rows.set(key, {key, title: titleOf(x), order: x.order ?? 0, titles: new Set(), cells: columns.map(() => null)});
			const row = rows.get(key);
			row.titles.add(JSON.stringify(titleOf(x)));
			row.cells[i] = row.cells[i] ? [].concat(row.cells[i], cellOf(x)) : cellOf(x);
		}));
		return [...rows.values()].map(({titles, ...r}) => {
			const equal = titles.size === 1 && r.cells.every(c => JSON.stringify(c) === JSON.stringify(r.cells[0]));
			return {...r, equal};
		});
	};
	/** The title without what only one column has: the text in parentheses, and what follows a semicolon. */
	const partTitle = ({title}) => {
		if (!title.name) return title;
		const name = columns.length > 1 ? title.name.replace(/\s*\([^)]*\)\s*$/, "") : title.name;
		return {name: name.replace(/;.*$/, "")};
	};
	const parts = collect(c => c.parts, p => p.key, partTitle, p => p.entries);
	return {
		facts: collect(c => c.facts, f => f[0], f => ({name: f[0]}), f => f[1]),
		parts: parts.sort((a, b) => a.order - b.order),
	};
}
