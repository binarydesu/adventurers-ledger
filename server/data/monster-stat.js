// Compact stat blocks of monsters for companions and Wild Shape forms.
// The data layer keeps one stat block per monster of the (policy-filtered) bestiary. Monster data is
// untrusted (homebrew), so every value is type-checked, cut to a size limit and copied into plain objects.

import {stripTags, crToNumber, entKey} from "../../shared/util.js";

const SIZE_NAMES = {T: "Tiny", S: "Small", M: "Medium", L: "Large", H: "Huge", G: "Gargantuan"};
const MOVES = ["walk", "fly", "swim", "climb", "burrow"];
const ABILS = ["str", "dex", "con", "int", "wis", "cha"];
const ENTRY_TYPES = new Set(["entries", "list", "table", "item", "itemSub", "inset", "insetReadaloud", "quote", "cell", "section"]);
const ENTRY_KEYS = ["type", "name", "entries", "items", "entry", "caption", "colLabels", "rows", "style"];

export const STAT_LIMITS = Object.freeze({entryChars: 20000, string: 3000, items: 60, depth: 6, sections: 30});

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const text = (v, max = 300) => (typeof v === "string" ? stripTags(v).replace(/\s+/g, " ").trim().slice(0, max) : "");
const num = (v, min, max) => (typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.trunc(v))) : null);

function moveValue (v) {
	if (typeof v === "number") return Math.max(0, Math.min(999, Math.trunc(v)));
	if (isObj(v) && typeof v.number === "number") return Math.max(0, Math.min(999, Math.trunc(v.number)));
	return 0;
}

/** Speed of a monster as plain numbers: {walk, fly, swim, climb, burrow, hover}. Missing movement is 0. */
export function speedNumbers (speed) {
	const out = {walk: 0, fly: 0, swim: 0, climb: 0, burrow: 0, hover: false};
	if (typeof speed === "number") {
		out.walk = moveValue(speed);
		return out;
	}
	if (!isObj(speed)) return out;
	for (const k of MOVES) out[k] = moveValue(speed[k]);
	out.hover = speed.canHover === true;
	return out;
}

/** "30 ft., fly 60 ft. (hover)" */
export function speedLine (sp) {
	const parts = [];
	if (sp.walk) parts.push(`${sp.walk} ft.`);
	for (const k of MOVES.slice(1)) if (sp[k]) parts.push(`${k} ${sp[k]} ft.${k === "fly" && sp.hover ? " (hover)" : ""}`);
	return parts.join(", ") || "0 ft.";
}

function sizeText (size) {
	const list = Array.isArray(size) ? size : [size];
	return list.filter(s => typeof s === "string").map(s => SIZE_NAMES[s] || text(s, 20)).join(" or ").slice(0, 60);
}

function typeText (type) {
	if (typeof type === "string") return text(type, 40);
	if (!isObj(type)) return "";
	let base = "";
	if (typeof type.type === "string") base = text(type.type, 40);
	else if (isObj(type.type) && Array.isArray(type.type.choose)) base = type.type.choose.filter(s => typeof s === "string").map(s => text(s, 40)).join(" or ");
	const tags = Array.isArray(type.tags) ? type.tags.map(t => (typeof t === "string" ? text(t, 30) : text(t?.tag, 30))).filter(Boolean) : [];
	return `${base}${tags.length ? ` (${tags.join(", ")})` : ""}`.slice(0, 100);
}

/** Armor class: a number for the first entry, and the text of all entries. */
function armorClass (ac) {
	if (!Array.isArray(ac) || !ac.length) return {value: null, text: ""};
	let value = null;
	const parts = [];
	for (const a of ac.slice(0, 5)) {
		if (typeof a === "number") {
			if (value == null) value = a;
			parts.push(String(a));
		} else if (isObj(a)) {
			if (typeof a.ac === "number") {
				if (value == null) value = a.ac;
				const from = Array.isArray(a.from) ? a.from.filter(s => typeof s === "string").map(s => text(s, 60)).join(", ") : "";
				parts.push(`${a.ac}${from ? ` (${from})` : ""}${typeof a.condition === "string" ? ` ${text(a.condition, 60)}` : ""}`);
			} else if (typeof a.special === "string") parts.push(text(a.special, 80));
		}
	}
	return {value: value == null ? null : Math.max(0, Math.min(99, value)), text: parts.join(", ").slice(0, 200)};
}

/** Flatten a 5etools resist / immune / vulnerable list into one line. */
function damageText (list, depth = 0) {
	if (!Array.isArray(list) || depth > 3) return "";
	const parts = [];
	for (const x of list.slice(0, 30)) {
		if (typeof x === "string") parts.push(text(x, 60));
		else if (isObj(x)) {
			for (const key of ["resist", "immune", "vulnerable", "conditionImmune"]) if (Array.isArray(x[key])) parts.push(damageText(x[key], depth + 1));
			if (typeof x.note === "string") parts.push(text(x.note, 100));
			if (typeof x.special === "string") parts.push(text(x.special, 100));
		}
	}
	return parts.filter(Boolean).join(", ").slice(0, 400);
}

/** Copy entries with a size budget. Unknown entry types and keys are dropped. */
function cleanEntries (node, budget, depth = 0) {
	if (node == null || depth > STAT_LIMITS.depth || budget.chars <= 0) return null;
	if (typeof node === "string") {
		const s = node.slice(0, STAT_LIMITS.string);
		budget.chars -= s.length;
		return s;
	}
	if (typeof node === "number") return node;
	if (Array.isArray(node)) {
		const out = [];
		for (const x of node.slice(0, STAT_LIMITS.items)) {
			const c = cleanEntries(x, budget, depth + 1);
			if (c != null) out.push(c);
		}
		return out;
	}
	if (!isObj(node) || typeof node.type !== "string" || !ENTRY_TYPES.has(node.type)) return null;
	const out = {};
	for (const k of ENTRY_KEYS) {
		if (node[k] == null) continue;
		const c = cleanEntries(node[k], budget, depth + 1);
		if (c != null) out[k] = c;
	}
	return out;
}

function cleanSection (list, budget) {
	if (!Array.isArray(list)) return [];
	const out = [];
	for (const x of list.slice(0, STAT_LIMITS.sections)) {
		if (!isObj(x) || typeof x.name !== "string") continue;
		const entries = cleanEntries(x.entries, budget);
		out.push({name: text(x.name, 120), entries: Array.isArray(entries) ? entries : []});
	}
	return out;
}

/** Spellcasting blocks of a monster become trait entries (header text and spell lines). */
function spellcastingTraits (list, budget) {
	if (!Array.isArray(list)) return [];
	const out = [];
	for (const sc of list.slice(0, 5)) {
		if (!isObj(sc)) continue;
		const lines = [];
		const names = arr => (Array.isArray(arr) ? arr.filter(s => typeof s === "string").slice(0, 40).join(", ") : "");
		if (Array.isArray(sc.headerEntries)) for (const h of sc.headerEntries.slice(0, 5)) if (typeof h === "string") lines.push(h.slice(0, 1000));
		if (names(sc.will)) lines.push(`At will: ${names(sc.will)}`);
		if (isObj(sc.daily)) for (const [k, v] of Object.entries(sc.daily).slice(0, 10)) if (names(v)) lines.push(`${text(k, 6).replace(/e$/, "")}/day${k.endsWith("e") ? " each" : ""}: ${names(v)}`);
		if (isObj(sc.spells)) {
			for (const [lvl, v] of Object.entries(sc.spells).slice(0, 10)) {
				const list2 = names(v?.spells);
				if (list2) lines.push(`${lvl === "0" ? "Cantrips" : `Level ${text(lvl, 3)}`}${typeof v.slots === "number" ? ` (${v.slots} slots)` : ""}: ${list2}`);
			}
		}
		if (!lines.length) continue;
		const entries = cleanEntries(lines, budget);
		out.push({name: text(sc.name || "Spellcasting", 120), entries: Array.isArray(entries) ? entries : []});
	}
	return out;
}

// --- The light list of the monster browser ------------------------------------------------------------

/** "1/4" or "12". Anything else ("Unknown", "None", markup) counts as no CR. */
function listCr (cr) {
	const raw = isObj(cr) ? cr.cr : cr;
	const s = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : "";
	return /^(\d{1,3}|1\/[248])$/.test(s) ? s : null;
}

/** The type in lower case, or a list of types when the data leaves a choice ("celestial or fiend"). */
function listType (type) {
	const one = v => text(v, 40).toLowerCase();
	if (!isObj(type)) return one(type);
	return Array.isArray(type.choose) ? type.choose.slice(0, 8).map(one).filter(Boolean) : "";
}

/** Short words of the data, such as the places where a monster lives. */
const listWords = v => (Array.isArray(v) ? [...new Set(v.slice(0, 20).map(x => text(x, 40).toLowerCase()).filter(Boolean))] : []);

/**
 * The monster browser filters in the browser, so it gets the whole bestiary in one answer. `index` is the monster
 * index of the compendium. A row is a short list, because there are thousands of them:
 * [name, source, CR or null, size letters ("SM"), type or list of types, hit points or null,
 *  movement besides walking (f fly, s swim, c climb, b burrow)] and, only when name and source do not give the
 * key of the stat block, the key. A monster that the encounter planner knows more about has four more values:
 * [key or null, places, kinds of treasure, marks (n a single person, l legendary actions)].
 */
export function monsterListRows (index) {
	const rows = new Map();
	for (const m of index || []) {
		if (!isObj(m) || typeof m.name !== "string" || typeof m.source !== "string") continue;
		const name = text(m.name, 120);
		const source = text(m.source, 40);
		if (!name || !source) continue;
		const sizes = (typeof m.size === "string" ? m.size.split("/") : []).filter(s => Object.hasOwn(SIZE_NAMES, s));
		const row = [name, source, listCr(m.cr), sizes.join(""), listType(m.type), num(m.hp, 0, 99999), MOVES.slice(1).filter(k => moveValue(m.speed?.[k])).map(k => k[0]).join("")];
		const key = entKey(name, source) !== m.k ? String(m.k) : null;
		const more = [listWords(m.places), listWords(m.treasure), `${m.named ? "n" : ""}${m.legendary ? "l" : ""}`];
		if (more.some(v => v.length)) row.push(key, ...more);
		else if (key) row.push(key);
		rows.set(m.k, row); // a later entry with the same key replaces the first one, as in the stat blocks
	}
	return [...rows.values()];
}

const pairs = (obj, max = 20) =>(isObj(obj) ? Object.entries(obj).slice(0, max).filter(([, v]) => typeof v === "string").map(([k, v]) => [text(k, 30), text(v, 20)]) : []);

/** Stat block of one raw 5etools monster (already resolved for _copy). Returns null for unusable input. */
export function buildMonsterStat (m, k) {
	if (!isObj(m) || typeof m.name !== "string" || typeof m.source !== "string") return null;
	const budget = {chars: STAT_LIMITS.entryChars};
	const ac = armorClass(m.ac);
	const speed = speedNumbers(m.speed);
	const hp = isObj(m.hp) ? m.hp : {};
	const abil = ABILS.map(a => num(m[a], 0, 99) ?? 10);
	const traits = cleanSection(m.trait, budget).concat(spellcastingTraits(m.spellcasting, budget)).slice(0, STAT_LIMITS.sections);
	const legendaryRaw = cleanSection(m.legendary, budget);
	return {
		k,
		name: text(m.name, 120),
		source: text(m.source, 40),
		size: sizeText(m.size),
		type: typeText(m.type),
		cr: m.cr == null ? null : text(String(typeof m.cr === "object" ? m.cr.cr ?? "" : m.cr), 8),
		crNum: crToNumber(m.cr),
		ac: ac.value,
		acText: ac.text,
		hp: num(hp.average, 0, 99999),
		hpFormula: typeof hp.formula === "string" ? text(hp.formula, 40) : null,
		hpSpecial: typeof hp.special === "string" ? text(hp.special, 100) : null,
		speed,
		speedText: speedLine(speed),
		abil,
		saves: pairs(m.save),
		skills: pairs(m.skill),
		senses: Array.isArray(m.senses) ? m.senses.filter(s => typeof s === "string").slice(0, 10).map(s => text(s, 60)).join(", ") : "",
		passive: num(m.passive, 0, 99),
		languages: Array.isArray(m.languages) ? m.languages.filter(s => typeof s === "string").slice(0, 15).map(s => text(s, 60)).join(", ") : "",
		resist: damageText(m.resist),
		immune: damageText(m.immune),
		vulnerable: damageText(m.vulnerable),
		conditionImmune: damageText(m.conditionImmune),
		traits,
		actions: cleanSection(m.action, budget),
		bonus: cleanSection(m.bonus, budget),
		reactions: cleanSection(m.reaction, budget),
		legendary: legendaryRaw,
	};
}
