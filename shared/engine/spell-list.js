// The rules of the Spells tab: casting times, the usage of a granted spell, the spells of items, the level groups
// of the boxes, and the spells that a character could prepare after a long rest. The results hold ids and
// numbers. The client turns them into text. The data is untrusted, so every field is checked.
import {ABILITIES, displayName} from "../util.js";
import {markedLevel} from "./cast-levels.js";
import {canRitual} from "./casting.js";
import {chargeId} from "./counters.js";
import {allTexts, plainTexts, READING, sentencesOf} from "./feature-text.js";
import {ruleFor} from "./rule-differences.js";

// -------------------------------------------------------------------------------------------------
// Casting time

const ACTION_UNITS = new Set(["action", "bonus", "reaction"]);
const LONGER_UNITS = new Set(["round", "minute", "hour", "day"]);

/**
 * The casting times of a spell. `type` is "action", "bonus" or "reaction" for one such action, or the unit of a
 * longer time with its number. Every other form is "other". Some spells have two times.
 */
export function castingTimes (sp) {
	const out = [];
	for (const time of Array.isArray(sp?.time) ? sp.time : []) {
		const unit = time?.unit;
		if (typeof unit !== "string" || !unit) continue;
		const number = Number.isInteger(time.number) && time.number > 0 ? time.number : 1;
		if ((ACTION_UNITS.has(unit) && number === 1) || LONGER_UNITS.has(unit)) out.push({type: unit, number});
		else out.push({type: "other", number, unit: unit.slice(0, 20)});
		if (out.length === 3) break;
	}
	return out;
}

/** The filters of the Spells tab. The first three are casting times. */
export const SPELL_CHIPS = ["action", "bonus", "reaction", "concentration", "ritual"];
const TIME_CHIPS = SPELL_CHIPS.slice(0, 3);

/** Whether a spell passes the filters that are on. One of the times is enough. Concentration and ritual must both fit. */
export function passesChips (sp, on) {
	const times = TIME_CHIPS.filter(c => on.has(c));
	if (times.length && !castingTimes(sp).some(c => times.includes(c.type))) return false;
	if (on.has("concentration") && !(Array.isArray(sp?.duration) && sp.duration.some(d => d?.concentration))) return false;
	return !on.has("ritual") || Boolean(sp?.meta?.ritual);
}

// -------------------------------------------------------------------------------------------------
// Usage

/** How a character uses a spell that a species, feat or feature gives. */
export function grantUsage ({kind, uses, isInText}) {
	if (kind === "prepared") return {id: "always"};
	if (isInText) return {id: "inText"};
	if (uses?.will) return {id: "will"};
	if (uses?.ritual) return {id: "ritual"};
	if (uses?.per) {
		const count = uses.count || 1;
		if (uses.per === "daily") return {id: "longRest", count};
		if (uses.per === "rest") return {id: "shortRest", count};
		if (uses.per === "resource") return {id: "resource", count, resource: uses.resourceName || null};
		return {id: "per", count, per: String(uses.per).slice(0, 20)};
	}
	return {id: kind === "known" ? "known" : "innate"};
}

const ITEM_USES = new Map([["will", "will"], ["daily", "day"], ["rest", "shortRest"], ["charges", "charge"], ["limited", "uses"], ["ritual", "ritual"]]);
const COUNTED = new Set(["day", "shortRest", "charge", "uses"]);
/** The recharge of a counter for the uses that the item itself does not count as charges. */
const RECHARGE_OF_USES = {__proto__: null, day: "day", shortRest: "short"};
const MAX_ITEM_SPELLS = 100;

/**
 * `attachedSpells` of an item. It is a list, or an object with the uses as its keys ("will", "daily", "charges",
 * ...). `ability` is the ability that the item names. Most items name none: they have a number of their own, or
 * their text says which ability counts. `castLevel` comes from the mark behind a name ("fireball#5"). A spell with a
 * number of uses for each day or rest has `limit` {count, recharge, group}. The spells of a `group` share their uses.
 */
export function parseAttachedSpells (attached) {
	const spells = [];
	const add = (list, usage, limit = null) => {
		for (const raw of list) {
			if (spells.length >= MAX_ITEM_SPELLS) return;
			if (typeof raw !== "string" || !raw || raw.length > 200) continue;
			spells.push({uid: raw.replace(/#[^|]*/g, ""), usage, castLevel: markedLevel(raw), ...(limit ? {limit} : {})});
		}
	};
	if (Array.isArray(attached)) add(attached, {id: "item"});
	if (!attached || typeof attached !== "object" || Array.isArray(attached)) return {ability: null, spells};
	for (const [key, value] of Object.entries(attached)) {
		if (key === "ability" || !value || typeof value !== "object") continue;
		const id = ITEM_USES.get(key) || "item";
		if (Array.isArray(value)) {
			add(value, {id: COUNTED.has(id) ? "item" : id});
			continue;
		}
		for (const [amount, list] of Object.entries(value)) {
			if (!Array.isArray(list)) continue;
			const count = parseInt(amount, 10);
			// "0 charges" costs nothing. An amount that is no number counts as 1.
			const uses = count > 0 ? count : 1;
			const recharge = RECHARGE_OF_USES[id];
			// "1e" is one use for each spell, and "1" is one use for all of them.
			const limit = recharge && count !== 0 ? {count: uses, recharge, group: /e$/i.test(amount) ? null : `${id}-${uses}`} : null;
			if (COUNTED.has(id)) add(list, count === 0 ? {id: "will"} : {id, count: uses}, limit);
			else add(list, {id});
		}
	}
	return {ability: ABILITIES.includes(attached.ability) ? attached.ability : null, spells};
}

const ITEM_SAVE = /\b(?:sav(?:e|ing throws?)(?: DC)?(?: of)? ?\(?|spell )\{@dc (\d{1,2})\}|\bsave DC (\d{1,2})\b|\bsav(?:e|ing throw) DC (?:is|of) (?:\{@dc )?(\d{1,2})\b/gi;
const ITEM_ATTACK = /\{@hit (\d{1,2})\} to hit|\battack bonus (?:of|is) (?:\{@hit |\+)?(\d{1,2})\b|\bspell attack bonus \+(\d{1,2})\b/gi;
const OWN_NUMBERS = /\byour (?:own )?(?:normal )?spell(?:casting ability| save DC| attack)/i;

/**
 * The numbers for the spells of an item, from its text, because the data has no field for them: {dc, attack} of the
 * item itself, or {own: true} when the spells use the numbers of the caster. An item with more than one save DC, such
 * as an artifact, gives none: the text does not say which spell has which.
 */
export function itemSpellNumbers (entries) {
	const found = {save: new Set(), attack: new Set()};
	let own = false;
	const walk = (node, depth) => {
		if (typeof node === "string") {
			const text = node.slice(0, 4000);
			for (const m of text.matchAll(ITEM_SAVE)) found.save.add(Number(m[1] || m[2] || m[3]));
			for (const m of text.matchAll(ITEM_ATTACK)) found.attack.add(Number(m[1] || m[2] || m[3]));
			own = own || OWN_NUMBERS.test(text);
		} else if (node && typeof node === "object" && depth < 8) for (const child of Object.values(node)) walk(child, depth + 1);
	};
	walk(entries, 0);
	const one = set => (set.size === 1 ? [...set][0] : null);
	const [dc, attack] = [one(found.save), one(found.attack)];
	return {...(dc != null ? {dc} : {}), ...(attack != null ? {attack} : {}), ...(own && !found.save.size && !found.attack.size ? {own} : {})};
}

// -------------------------------------------------------------------------------------------------
// The boxes of the Spells tab

/** The rows by spell level, as groups in the order of the levels. A spell that the data does not have has no row. */
function groupByLevel (rows, idx) {
	const levels = new Map();
	rows.forEach(row => {
		const sp = idx.spells.get(row.key);
		if (!sp) return;
		if (!levels.has(sp.level)) levels.set(sp.level, []);
		levels.get(sp.level).push({...row, level: sp.level, name: sp.name});
	});
	return [...levels].sort((a, b) => a[0] - b[0]).map(([level, list]) => {
		// The spells that the player chose come first, in their order. The granted ones follow by name.
		const chosen = list.filter(r => !r.from);
		const granted = list.filter(r => r.from).sort((a, b) => a.name.localeCompare(b.name) || a.from.name.localeCompare(b.from.name));
		return {level, rows: [...chosen, ...granted].map(({name, ...row}) => row)};
	});
}

const CHARGES = new Set(["charge", "charges"]);

/** The numbers for a spell. `attackDice` is there only with proficiency dice. */
const numbersOf = ({ability, dc, attack, attackDice}) => ({ability, dc, attack, ...(attackDice ? {attackDice} : {})});

/**
 * One row for each spell of one origin. Two usages of the same spell from the same origin (always prepared, and
 * once per long rest without a slot) are two notes of one row. Another ability or cast level is another row.
 * Equal items share a row. Its `charges` say which inventory entries can pay for the spell, and how much. Its
 * `freeUses` say the same for the counters of the free uses. `points`: spell points take the place of the slots.
 */
function grantedRows (grants, box, points) {
	const rows = new Map();
	for (const g of grants) {
		const from = {type: g.origin?.type || "", name: g.origin?.name || ""};
		const castLevel = g.castLevel || null;
		const id = [g.key, from.type, from.name, g.ability || "", castLevel || ""].join("|");
		const usage = g.usage || grantUsage(g);
		let row = rows.get(id);
		if (!row) {
			// The numbers of a row show only when the head of the box does not give them.
			const differs = Boolean(g.ability) && (!box || g.ability !== box.ability || g.dc !== box.dc || g.attack !== box.attack);
			row = {id, key: g.key, from, usage: [], charges: [], freeUses: [], castLevel, ...numbersOf(g), differs};
			rows.set(id, row);
		}
		addNote(row.usage, usage);
		if (g.slots) addNote(row.usage, {id: points ? "spellPoints" : "slots"});
		if (g.origin?.entryId && CHARGES.has(usage.id)) row.charges.push({id: chargeId(g.origin.entryId), count: usage.count || 1});
		if (g.counterId && !row.freeUses.some(u => u.id === g.counterId)) row.freeUses.push({id: g.counterId, count: 1});
	}
	return [...rows.values()];
}

/** Add a usage note that is not in the list yet. */
function addNote (notes, note) {
	if (!notes.some(n => JSON.stringify(n) === JSON.stringify(note))) notes.push(note);
}

/** The spells of the spellbook that a class can cast as rituals only: `asRitual` has those with a row as a ritual already. */
function bookRituals (block, idx, asRitual) {
	const keys = block.ritual === "book" ? block.spellbook || [] : [];
	return keys.filter(key => !asRitual.has(key) && idx.spells.get(key)?.meta?.ritual).map(key => ({
		id: `book|${key}`, key, from: {type: "spellbook", name: ""}, usage: [{id: "ritual"}], castLevel: null, ...numbersOf(block), differs: false,
	}));
}

/**
 * The boxes of the Spells tab: one for each caster class, with its level groups. A row without `from` is a spell
 * that the player chose for the class. Every other spell has its origin. With exactly one caster class, the spells
 * from species, feats, items and other places are in its box. Otherwise `other` is a box for them.
 */
export function spellBoxes (result, idx) {
	const sc = result.sheet.spellcasting;
	const pools = new Map(result.pools.map(p => [p.id, p.value]));
	const outside = [...sc.other, ...sc.itemSpells];
	const single = sc.classes.length === 1;
	const boxes = sc.classes.map(block => {
		const id = suffix => pools.get(`spells:${block.classKey}:${suffix}`);
		const chosen = [...(id("cantrips") || []), ...(id("prepared") || id("known") || [])].map((key, i) => ({
			id: `chosen|${i}|${key}`, key, from: null, usage: [], castLevel: null, ...numbersOf(block), differs: false,
		}));
		const granted = grantedRows([...block.grants, ...(single ? outside : [])], block, sc.points);
		// A row that is no ritual, such as the spell of an item, does not replace the ritual of the book.
		const isRitual = row => canRitual(idx.spells.get(row.key), row, {ruleset: result.ruleset, block});
		const asRitual = new Set([...chosen, ...granted].filter(isRitual).map(row => row.key));
		return {block, groups: groupByLevel([...chosen, ...granted, ...bookRituals(block, idx, asRitual)], idx)};
	});
	const groups = single ? [] : groupByLevel(grantedRows(outside, null, sc.points), idx);
	return {boxes, other: groups.length ? {groups} : null};
}

// -------------------------------------------------------------------------------------------------
// Spells to prepare after a long rest

const ONE_PER_LONG_REST = /long rest[^.]{0,80}?\breplace one spell on your list\b/i;

const USES_SLOTS = /\b(?:using|use) (?:any )?spell slots you have\b|\bif you have spell slots\b[^.]*\byou can cast\b[^.]*\bwith them\b/i;

/**
 * Whether the text of a species or a feat lets the character cast its spells with spell slots too, after the free
 * use. The sentence has the words "using any spell slots you have". The data has no field for this. The text counts
 * for every spell of the entry with a free use.
 */
export const allowsSlots = entries => allTexts(entries).flatMap(text => sentencesOf(text, READING.asWritten)).some(line => USES_SLOTS.test(line));

/** The first entry or feature with this name, also one that is nested in the entries of a feature. */
function namedEntry (node, name, depth = 0) {
	if (!node || typeof node !== "object" || depth > 8) return null;
	if (node.name === name) return node;
	for (const child of Object.values(node)) {
		const found = namedEntry(child, name, depth + 1);
		if (found) return found;
	}
	return null;
}

/**
 * How a class casts rituals: "listed" (the spells that it has on its sheet), "book" (also every ritual in its
 * spellbook) or null. In 2024 every caster casts its prepared rituals. In 2014 the class needs the Ritual Casting
 * text. The data has no field for either, so the names of the features and their texts say it.
 */
export function ritualRule (ruleset, features) {
	if (!ruleFor(ruleset, "ritualsNeedFeature")) return namedEntry(features, "Ritual Adept") ? "book" : "listed";
	const text = namedEntry(features, "Ritual Casting");
	if (!text) return null;
	return /spellbook/i.test(plainTexts(text.entries).join(" ")) ? "book" : "listed";
}

/**
 * Whether a caster changes its prepared spells on a long rest: "all" (as many as it likes), "one" (it replaces
 * one spell) or null. `src` is the class or subclass that casts, and `features` are its features. The data says
 * when a class can change, but only the text of a feature says that it is one spell.
 */
export function prepareRule (src, features) {
	if (!src?.preparedSpells && !src?.preparedSpellsProgression) return null;
	// The 2014 wizard has no field for the change. A class that prepares from a spellbook changes on a long rest.
	const longRest = src.preparedSpellsChange === "restLong" || (!src.preparedSpellsChange && Array.isArray(src.spellsKnownProgressionFixed));
	if (!longRest) return null;
	return (features || []).some(f => ONE_PER_LONG_REST.test(plainTexts(f?.entries).join(" "))) ? "one" : "all";
}

/**
 * All spells that a class of the character could prepare after the next long rest: the class list up to the
 * highest level that it can prepare, or the spells of the spellbook, and the spells that are always prepared.
 * Cantrips are not prepared. null for a class that cannot change its spells on a long rest.
 */
export function preparableSpells (result, idx, classKey) {
	const sc = result.sheet.spellcasting;
	const block = sc.classes.find(b => b.classKey === classKey);
	if (!block?.prepareChange) return null;
	const pool = result.pools.find(p => p.id === `spells:${classKey}:prepared`);
	if (!pool) return null;
	const prepared = new Set(pool.value);
	const listed = new Set(pool.options.map(o => o.value));
	// The options of the Pool do not have the always prepared spells, because they take no place.
	const always = new Map();
	for (const g of block.grants) if (g.kind === "prepared") always.set(g.key, g.origin?.name || block.className);
	// A species or feat can also keep a spell prepared. That counts for a spell of this list.
	for (const g of sc.other) {
		if (g.kind === "prepared" && block.alwaysListed.includes(g.key) && !always.has(g.key)) always.set(g.key, g.origin?.name || "");
	}
	const rows = [...new Set([...listed, ...always.keys()])].map(key => {
		const sp = idx.spells.get(key);
		if (!(sp?.level > 0)) return null;
		return {key, level: sp.level, name: sp.name, prepared: prepared.has(key), always: always.has(key) ? always.get(key) : null};
	}).filter(Boolean).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
	return {
		classKey,
		className: block.className,
		rule: block.prepareChange,
		maxLevel: block.maxLevel,
		limit: pool.limit,
		count: pool.value.length,
		fromBook: Boolean(block.book),
		rows,
		poolId: pool.id,
		value: pool.value,
	};
}

// -------------------------------------------------------------------------------------------------
// The spells for paper
// -------------------------------------------------------------------------------------------------

/**
 * All spells of a character for the print view and the PDF, each spell once. A section has the `block` of a class, or
 * null for the spells that no class has. Its `ready` spells are cantrips, chosen spells and always prepared spells. Its
 * `book` spells are in the spellbook only. A row is {key, spell, from}: `from` names what else gives the spell, such
 * as a species or an item. The rows go by level, then by name.
 */
export function sheetSpells (result, idx) {
	const sc = result.sheet.spellcasting;
	const rows = new Map();
	const add = (list, key, from) => {
		const spell = idx.spells.get(key);
		if (!spell) return;
		if (!rows.has(key)) {
			rows.set(key, {key, spell, from: []});
			list.push(rows.get(key));
		}
		const row = rows.get(key);
		if (from && !row.from.includes(from)) row.from.push(from);
	};
	const values = (block, kind) => result.pools.find(p => p.id === `spells:${block.classKey}:${kind}`)?.value || [];
	const sections = sc.classes.map(block => {
		const ready = [];
		for (const kind of ["cantrips", "prepared", "known"]) for (const key of values(block, kind)) add(ready, key);
		for (const g of block.grants) add(ready, g.key, g.origin?.name);
		return {block, ready, book: []};
	});
	const others = {block: null, ready: [], book: []};
	for (const g of [...sc.other, ...(sc.itemSpells || [])]) add(others.ready, g.key, g.origin?.name);
	for (const s of sections) for (const key of s.block.spellbook || []) add(s.book, key);
	const order = (a, b) => (a.spell.level || 0) - (b.spell.level || 0) || String(a.spell.name).localeCompare(String(b.spell.name));
	for (const s of [...sections, others]) {
		s.ready.sort(order);
		s.book.sort(order);
	}
	return [...sections, ...(others.ready.length ? [others] : [])];
}

/** The parts of an `additionalSpells` block that have spells. */
const GRANT_PARTS = ["known", "prepared", "innate", "expanded"];
/** The spells that a label names. The data is untrusted, so a block can have any number of them. */
const LABEL_SPELLS = 4;
const LABEL_SEARCH = 60;

/** The words for a spell filter such as "level=0|class=Wizard": "Wizard cantrip". */
function filterWords (filter, many) {
	const values = key => new RegExp(`(?:^|\\|)\\s*${key}\\s*=([^|]*)`, "i").exec(filter)?.[1].split(";").map(x => x.trim()).filter(Boolean) || [];
	const [levels, classes] = [values("level"), values("class")];
	const cantrip = levels.length === 1 && levels[0] === "0";
	const words = [
		!cantrip && levels.length ? `level ${levels.join(" or ")}` : "",
		classes.map(displayName).join(" or "),
		cantrip ? "cantrip" : "spell",
	];
	return `${words.filter(Boolean).join(" ")}${many ? "s" : ""}`;
}

/**
 * What a block of `additionalSpells` without a name gives, as the label of an option: "Dancing Lights" or
 * "Mage Hand, one Wizard cantrip". `nameOf(ref)` gives the name of a spell. An empty text: the block names nothing.
 */
export function spellBlockLabel (block, nameOf) {
	const names = new Set();
	/** A choice: "one Wizard cantrip", or "2 of" and the first names of a list. */
	const readChoice = ({choose, count}) => {
		const n = Number(count) || Number(choose.count) || 1;
		const number = n === 1 ? "one" : String(n);
		if (typeof choose === "string") names.add(`${number} ${filterWords(choose, n > 1)}`);
		else if (Array.isArray(choose.from)) {
			const shown = choose.from.slice(0, LABEL_SPELLS).map(x => nameOf(String(x))).join(", ");
			names.add(`${number} of ${shown}${choose.from.length > LABEL_SPELLS ? ", \u2026" : ""}`);
		}
	};
	const read = node => {
		if (names.size >= LABEL_SEARCH || !node) return;
		if (typeof node === "string") names.add(nameOf(node));
		else if (Array.isArray(node)) node.forEach(read);
		else if (typeof node !== "object") return;
		else if (typeof node.all === "string") names.add(`all ${filterWords(node.all, true)}`);
		else if (node.choose) readChoice(node);
		else Object.values(node).forEach(read);
	};
	for (const part of GRANT_PARTS) read(block?.[part]);
	const all = [...names].filter(Boolean);
	const more = all.length - LABEL_SPELLS;
	return more > 1 ? `${all.slice(0, LABEL_SPELLS).join(", ")} and ${more} more` : all.join(", ");
}
