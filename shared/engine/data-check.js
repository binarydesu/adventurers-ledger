// Checks the entries of the rules data before the engine reads them. The 5etools format can change, and homebrew is
// often less exact than the books. A value with a clear meaning is repaired. A value that the engine cannot read is
// taken out, so that it never breaks a character, and the entry keeps a note about it in `_check`.
//
// A note is {code, field, value}. The codes:
//   shape  the field has a form that the app does not know
//   value  the app does not know this value ("skill: riding")
//   skills the entry gives expertise for a tool, but the app has it only for skills
//   ref    the entry names something that the data does not have
//   copy   the entry is a copy, and the app could not build it completely
//   time   the entry gives a resistance only for a time, so the sheet does not have it (from the engine)
//   limit  the damage of an attack counts only under a condition, so the attack has no row (from the engine)
// The report also has {code: "field"} for fields that the app does not know, {code: "list"} for empty lists,
// {code: "source"} for homebrew entries with the source of another file, and {code: "clash"} for homebrew that is not used.

import {isObj, map} from "./data-check/forms.js";
import {FORMS, isKnownField} from "./data-check/fields.js";
import {referenceIndex} from "./data-check/reference-index.js";
import {sourceOf} from "./data-index.js";
import {lc} from "../util.js";

const MAX_NOTES = 12;
const MAX_ROWS = 300;
const MAX_NAMES = 5;

/** The entry kinds that the engine reads for a character. */
export const CHECKED_KINDS = [
	"class", "subclass", "classFeature", "subclassFeature", "race", "subrace", "background", "feat", "optionalfeature", "spell",
	"item", "baseitem", "magicvariant",
];

/**
 * Check one entry. Returns the entry for the engine: the same object when it is fine, else a repaired copy.
 * `ctx` finds the entries that it names (see `referenceIndex`). Without it, no name is checked.
 */
export function checkEntry (kind, ent, ctx = null) {
	const notes = new Map();
	let field = "";
	const note = (code, value) => {
		const row = {code, field};
		if (value != null) row.value = String(typeof value === "object" ? JSON.stringify(value) : value).slice(0, 80);
		if (notes.size < MAX_NOTES) notes.set(`${code}|${field}|${row.value || ""}`, row);
	};
	if (ent._copyIssue) {
		field = "_copy";
		note("copy", ent._copyIssue);
	}
	/** Apply a table of forms. A table in it is for the fields of the object there, and a note names the inner field. */
	const apply = (obj, table) => {
		let changed = false;
		const out = [];
		for (const [k, v] of Object.entries(obj)) {
			const form = table.get(k);
			field = k;
			let next = v;
			// Only the check writes notes. Homebrew cannot bring its own.
			if (k === "_check") next = undefined;
			else if (form instanceof Map) next = isObj(v) ? apply(v, form) : map(v, note);
			else if (form) next = form(v, note, ctx?.for(ent));
			if (next !== v) changed = true;
			if (next !== undefined) out.push([k, next]);
		}
		return changed ? Object.fromEntries(out) : obj;
	};
	const out = apply(ent, FORMS[kind]);
	// A sidekick has the hit dice of its monster.
	if (kind === "class" && ent.hd === undefined && !ent.isSidekick) {
		field = "hd";
		note("shape");
	}
	return notes.size ? {...out, _check: [...notes.values()]} : out;
}

const isFilledText = v => typeof v === "string" && v !== "";

/** The names of the fields of an entry. Those that a magic variant gives to an item count too. */
function fieldNames (kind, ent) {
	const inherited = kind === "magicvariant" && isObj(ent.inherits) ? Object.keys(ent.inherits) : [];
	return new Set([...Object.keys(ent), ...inherited]);
}

/**
 * Check all lists of the data. Returns {lists, report}. `lists` has the checked entries. The report counts equal
 * notes once: {official: {total, rows}, brews: {[brewId]: {total, rows}}} with rows {code, kind, field, value, n, names}.
 */
export function checkData (lists) {
	const ctx = referenceIndex(lists);
	const groups = new Map();
	const add = (ent, kind, row) => {
		const id = ent?._brew || "";
		if (!groups.has(id)) groups.set(id, new Map());
		const rows = groups.get(id);
		const key = [row.code, kind, row.field, lc(row.value)].join("|");
		const known = rows.get(key);
		const name = typeof ent?.name === "string" ? ent.name.slice(0, 120) : "";
		if (!known) rows.set(key, {...row, kind, n: 1, names: name ? [name] : []});
		else {
			known.n++;
			if (name && known.names.length < MAX_NAMES && !known.names.includes(name)) known.names.push(name);
		}
	};
	const out = {};
	for (const kind of CHECKED_KINDS) {
		out[kind] = [];
		for (const ent of lists[kind] || []) {
			// Without a name and a source nothing can refer to the entry.
			if (!isObj(ent) || !isFilledText(ent.name) || !isFilledText(sourceOf(kind, ent))) {
				add(ent, kind, {code: "shape", field: "name"});
				continue;
			}
			const checked = checkEntry(kind, ent, ctx);
			for (const row of checked._check || []) add(ent, kind, row);
			for (const k of fieldNames(kind, ent)) if (!isKnownField(k, kind)) add(ent, kind, {code: "field", field: k.slice(0, 80)});
			out[kind].push(checked);
		}
	}
	const report = {official: {total: 0, rows: []}, brews: {}};
	const ids = [...groups.keys()];
	report.brews = Object.fromEntries(ids.filter(Boolean).map(id => [id, summary(groups.get(id))]));
	if (groups.has("")) report.official = summary(groups.get(""));
	return {lists: out, report};
}

const CODE_ORDER = ["list", "copy", "shape", "field", "ref", "value", "skills"];
function summary (rows) {
	const all = [...rows.values()].sort((a, b) => CODE_ORDER.indexOf(a.code) - CODE_ORDER.indexOf(b.code) || b.n - a.n);
	return {total: all.length, rows: all.slice(0, MAX_ROWS)};
}
