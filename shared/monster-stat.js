// Compact stat blocks of monsters and of the NPCs of a DM. Monster data is untrusted (homebrew), so every value is
// type-checked, cut to a size limit and copied into plain objects. The browser uses this file for the preview of an NPC.

import {ABILITIES, abilityMod, stripTags, crToNumber, crToPb, lc, SIZE_NAMES} from "./util.js";

export const MOVES = ["walk", "fly", "swim", "climb", "burrow"];
const ENTRY_TYPES = new Set(["entries", "list", "table", "item", "itemSub", "inset", "insetReadaloud", "quote", "cell", "section"]);
const ENTRY_KEYS = ["type", "name", "entries", "items", "entry", "caption", "colLabels", "rows", "style"];

export const STAT_LIMITS = Object.freeze({entryChars: 20000, string: 3000, items: 60, depth: 6, sections: 30, ac: 200, defense: 400});

/** How long the text of a formula for the armor class or the hit points can be. */
export const FORMULA_LENGTH = 400;

export const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
export const text = (v, max = 300) => (typeof v === "string" ? stripTags(v).replace(/\s+/g, " ").trim().slice(0, max) : "");
export const num = (v, min, max) => (typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.trunc(v))) : null);

export function moveValue (v) {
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
	if (typeof type === "string") return text(type, 100);
	if (!isObj(type)) return "";
	let base = "";
	if (typeof type.type === "string") base = text(type.type, 100);
	else if (isObj(type.type) && Array.isArray(type.type.choose)) base = type.type.choose.filter(s => typeof s === "string").map(s => text(s, 40)).join(" or ");
	const tags = Array.isArray(type.tags) ? type.tags.map(t => (typeof t === "string" ? text(t, 30) : text(t?.tag, 30))).filter(Boolean) : [];
	return `${base}${tags.length ? ` (${tags.join(", ")})` : ""}`.slice(0, 100);
}

/** A number that the data has as text, as many homebrew files do for the hit points. Null for any other text. */
export const numberInText = v => (typeof v === "string" && /^\d{1,5}$/.test(v.trim()) ? Number(v) : null);

/** The hit points of a raw monster as a number, or null when the data has only a formula for them. */
export const fixedHitPoints = hp => hp?.average ?? numberInText(hp?.special);

/** Armor class: a number for the first entry, and the text of all entries. */
export function armorClass (ac) {
	if (!Array.isArray(ac) || !ac.length) return {value: null, text: ""};
	let value = null;
	const parts = [];
	for (const entry of ac.slice(0, 5)) {
		const a = numberInText(entry?.special) ?? entry;
		if (typeof a === "number") {
			if (value == null) value = a;
			parts.push(String(a));
		} else if (isObj(a)) {
			if (typeof a.ac === "number") {
				if (value == null) value = a.ac;
				const from = Array.isArray(a.from) ? a.from.filter(s => typeof s === "string").map(s => text(s, 60)).join(", ") : "";
				parts.push(`${a.ac}${from ? ` (${from})` : ""}${typeof a.condition === "string" ? ` ${text(a.condition, 60)}` : ""}`);
			} else if (typeof a.special === "string") parts.push(text(a.special, FORMULA_LENGTH));
		}
	}
	return {value: value == null ? null : Math.max(0, Math.min(99, value)), text: parts.join(", ")};
}

/**
 * Flatten a 5etools resist / immune / vulnerable list into one line. A note follows its types without a comma. A semicolon
 * stands beside a group with a note, as in the books. It shows for which types the note counts (`defenseList` in npc.js).
 */
export function damageText (list, depth = 0) {
	if (!Array.isArray(list) || depth > 3) return "";
	const parts = [];
	for (const x of list.slice(0, 30)) {
		if (typeof x === "string") parts.push([text(x, 60)]);
		else if (isObj(x)) {
			const own = [];
			for (const key of ["resist", "immune", "vulnerable", "conditionImmune"]) if (Array.isArray(x[key])) own.push(damageText(x[key], depth + 1));
			if (typeof x.special === "string") own.push(text(x.special, 200));
			const [before, note] = [text(x.preNote, 100), text(x.note, 100)];
			const line = [before, own.filter(Boolean).join(", "), note].filter(Boolean).join(" ");
			parts.push([line, Boolean(before || note || x.special)]);
		}
	}
	const shown = parts.filter(([line]) => line);
	return shown.map(([line, group], i) => (i ? `${group || shown[i - 1][1] ? ";" : ","} ${line}` : line)).join("");
}

/** The parts of a line between the commas. A comma in parentheses or in a number such as 1,000 does not count. */
export const commaParts = line => String(line || "").split(/,(?!\d{3}\b)(?![^(]*\))/).map(x => x.trim()).filter(Boolean);

/**
 * "fire, cold; piercing, slashing from nonmagical attacks" as the list of a defense. A group with other words than the known
 * types stays together, because its note counts for all its types.
 */
export function defenseList (line, known) {
	const isKnown = x => known.includes(x.toLowerCase());
	const groups = String(line || "").split(/;(?![^(]*\))/).map(x => x.trim()).filter(Boolean);
	return groups.flatMap(group => {
		const parts = commaParts(group);
		return parts.every(isKnown) ? parts.map(x => x.toLowerCase()) : [{special: group}];
	});
}

/** The roll of a cell of a table: {exact} or {min, max}, with `pad` for a result such as "07". null for anything else. */
function cellRoll (roll) {
	if (!isObj(roll)) return null;
	const whole = Number.isSafeInteger;
	const range = whole(roll.exact) ? {exact: roll.exact} : whole(roll.min) && whole(roll.max) ? {min: roll.min, max: roll.max} : null;
	return range && (roll.pad === true ? {...range, pad: true} : range);
}

/** Copy entries with a size budget. Unknown entry types and keys are dropped. */
export function cleanEntries (node, budget, depth = 0) {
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
	const roll = node.type === "cell" ? cellRoll(node.roll) : null;
	if (roll) out.roll = roll;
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

const strings = list => (Array.isArray(list) ? list : []).filter(s => typeof s === "string");
const entriesOfObject = (v, max) => (isObj(v) ? Object.entries(v).slice(0, max) : []);

/** The lines of one spellcasting block: its header, and the spells by day and by level. */
function spellLines (casting) {
	const names = list => strings(list).slice(0, 40).join(", ");
	const header = Array.isArray(casting.headerEntries) ? casting.headerEntries.slice(0, 5) : [];
	const lines = strings(header).map(line => line.slice(0, 1000));
	if (names(casting.will)) lines.push(`At will: ${names(casting.will)}`);
	// "2e" are two uses of each spell in a day.
	for (const [uses, list] of entriesOfObject(casting.daily, 10)) {
		if (names(list)) lines.push(`${text(uses, 6).replace(/e$/, "")}/day${uses.endsWith("e") ? " each" : ""}: ${names(list)}`);
	}
	for (const [level, value] of entriesOfObject(casting.spells, 10)) {
		const spells = names(value?.spells);
		// A level with slots and without spells is still good for a spell of a lower level.
		if (!spells && !(value?.slots > 0)) continue;
		const title = level === "0" ? "Cantrips" : `Level ${text(level, 3)}`;
		const slots = typeof value.slots === "number" ? ` (${value.slots} slots)` : "";
		lines.push(`${title}${slots}${spells ? `: ${spells}` : ""}`);
	}
	return lines;
}

/** Spellcasting blocks of a monster become trait entries (header text and spell lines). */
function spellcastingTraits (list, budget) {
	if (!Array.isArray(list)) return [];
	const out = [];
	for (const sc of list.slice(0, 5)) {
		if (!isObj(sc)) continue;
		const lines = spellLines(sc);
		if (!lines.length) continue;
		const entries = cleanEntries(lines, budget);
		out.push({name: text(sc.name || "Spellcasting", 120), entries: Array.isArray(entries) ? entries : []});
	}
	return out;
}

/** The bonus to the initiative: as the data says it, or from Dexterity. */
export function initiativeBonus (m) {
	const dexMod = abilityMod(m.dex ?? 10);
	const ini = m.initiative;
	if (typeof ini === "number") return ini;
	if (ini && typeof ini.initiative === "number") return ini.initiative;
	if (ini && typeof ini.proficiency === "number") return dexMod + ini.proficiency * crToPb(m.cr);
	return dexMod;
}

/** [name, bonus] of the saving throws or the skills. */
const pairs = obj => entriesOfObject(obj, 20).filter(([, v]) => typeof v === "string").map(([k, v]) => [text(k, 30), text(v, 20)]);
/** At most `max` texts in one line. */
const oneLine = (list, max) => strings(list).slice(0, max).map(s => text(s, 200)).join(", ");

/** What brings this creature: its class, such as "artificer|efa", and the lowest level of its spell. */
function summonedBy (m) {
	const level = num(m.summonedBySpellLevel, 1, 9);
	return {
		...(typeof m.summonedByClass === "string" ? {summonedByClass: lc(text(m.summonedByClass, 200))} : {}),
		...(level ? {summonedBySpellLevel: level} : {}),
	};
}

/**
 * Stat block of one raw 5etools monster (already resolved for _copy). Returns null for unusable input. An NPC has a check
 * of its own for the length of its texts, so it can give a higher `entryChars`.
 */
export function buildMonsterStat (m, k, {entryChars = STAT_LIMITS.entryChars} = {}) {
	if (!isObj(m) || typeof m.name !== "string" || typeof m.source !== "string") return null;
	const budget = {chars: entryChars};
	const ac = armorClass(m.ac);
	const speed = speedNumbers(m.speed);
	const hp = isObj(m.hp) ? m.hp : {};
	const abil = ABILITIES.map(a => num(m[a], 0, 99) ?? 10);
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
		hp: num(fixedHitPoints(hp), 0, 99999),
		hpFormula: typeof hp.formula === "string" ? text(hp.formula, 40) : null,
		initiative: num(initiativeBonus(m), -20, 99) ?? abilityMod(abil[ABILITIES.indexOf("dex")]),
		hpSpecial: typeof hp.special === "string" && numberInText(hp.special) === null ? text(hp.special, FORMULA_LENGTH) : null,
		...summonedBy(m),
		speed,
		speedText: speedLine(speed),
		abil,
		saves: pairs(m.save),
		skills: pairs(m.skill),
		senses: oneLine(m.senses, 10),
		passive: num(m.passive, 0, 99),
		languages: oneLine(m.languages, 15),
		resist: damageText(m.resist).slice(0, STAT_LIMITS.defense),
		immune: damageText(m.immune).slice(0, STAT_LIMITS.defense),
		vulnerable: damageText(m.vulnerable).slice(0, STAT_LIMITS.defense),
		conditionImmune: damageText(m.conditionImmune).slice(0, STAT_LIMITS.defense),
		traits,
		actions: cleanSection(m.action, budget),
		bonus: cleanSection(m.bonus, budget),
		reactions: cleanSection(m.reaction, budget),
		legendary: legendaryRaw,
	};
}

/** The same texts inside of entries, each changed by `word`. The kind of an entry and the look of a list are no texts. */
function wordEntries (node, word) {
	if (typeof node === "string") return word(node);
	if (Array.isArray(node)) return node.map(x => wordEntries(x, word));
	if (!isObj(node)) return node;
	const isKept = ([key, v]) => key !== "style" || /^list-[a-z-]{1,40}$/.test(v);
	const isCode = key => key === "type" || key === "style";
	return Object.fromEntries(Object.entries(node).filter(isKept).map(([key, v]) => [key, isCode(key) ? v : wordEntries(v, word)]));
}

/**
 * A stat block for somebody who may not trust it, or who may not get all of it: a new one from the known fields of `stat`,
 * each with its type and its limit. A field that this list does not name stays out. `word` changes each line, and `inText`
 * changes each text and each name of the traits and actions.
 */
export function copyStat (stat, {word = x => x, inText = word, entryChars = STAT_LIMITS.entryChars} = {}) {
	if (!isObj(stat) || typeof stat.name !== "string") return null;
	const budget = {chars: entryChars};
	const line = (key, max) => word(text(stat[key], max));
	const orNull = (key, max) => (typeof stat[key] === "string" ? line(key, max) : null);
	const isRow = x => Array.isArray(x) && typeof x[0] === "string" && typeof x[1] === "string";
	const rows = list => (Array.isArray(list) ? list : []).slice(0, 20).filter(isRow).map(([k, v]) => [word(text(k, 30)), word(text(v, 20))]);
	const section = key => cleanSection(stat[key], budget).map(x => ({name: inText(x.name), entries: wordEntries(x.entries, inText)}));
	const {sidekick} = stat;
	return {
		k: null, name: line("name", 120), source: "", size: line("size", 60), type: line("type", 100),
		cr: orNull("cr", 8), crNum: crToNumber(text(stat.cr, 8)),
		ac: num(stat.ac, 0, 99), acText: line("acText", FORMULA_LENGTH),
		hp: num(stat.hp, 0, 99999), hpFormula: orNull("hpFormula", 40), hpSpecial: orNull("hpSpecial", FORMULA_LENGTH),
		initiative: num(stat.initiative, -20, 99),
		speed: {...Object.fromEntries(MOVES.map(k => [k, moveValue(stat.speed?.[k])])), hover: stat.speed?.hover === true},
		speedText: line("speedText", 200),
		abil: ABILITIES.map((_, i) => num(stat.abil?.[i], 0, 99) ?? 10), saves: rows(stat.saves), skills: rows(stat.skills),
		senses: line("senses", 2100), passive: num(stat.passive, 0, 99), languages: line("languages", 3100),
		resist: line("resist", 400), immune: line("immune", 400), vulnerable: line("vulnerable", 400), conditionImmune: line("conditionImmune", 400),
		traits: section("traits"), actions: section("actions"), bonus: section("bonus"), reactions: section("reactions"), legendary: section("legendary"),
		...(isObj(sidekick) ? {sidekick: {name: word(text(sidekick.name, 120)), level: num(sidekick.level, 1, 20) ?? 1}} : {}),
	};
}
