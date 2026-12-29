// The tables that the encounter planner and the loot generator need: experience points, encounter budgets and treasure.
// They come from the books and the loot file of the operator's 5etools data. The app has no copy of them. A table that
// is missing or has another form is null, and the planner then works without it.
// The data is untrusted, so every cell is checked and copied into plain lists.

import {parseDice} from "../../shared/dice.js";

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const list = v => (Array.isArray(v) ? v : []);
const lc = s => String(s ?? "").toLowerCase();

const LEVELS = 20;
const CR_RE = /^(\d{1,2}|1\/[248])$/;
const AMOUNT_RE = /^(\d{1,3}d\d{1,3}(?:[+-]\d{1,4})?)(?:\*\d{1,6})?$/;
const XP_TABLE = "experience points by challenge rating";
const EDITIONS = new Map([["xdmg", "2024"], ["dmg", "2014"]]);
const COINS = ["cp", "sp", "ep", "gp", "pp"];

/** All tables of a book by their caption in lower case. */
function tablesOf (book) {
	const out = new Map();
	const open = [book];
	while (open.length) {
		const node = open.pop();
		if (Array.isArray(node)) open.push(...node);
		else if (isObj(node)) {
			if (node.type === "table" && typeof node.caption === "string" && Array.isArray(node.rows)) out.set(lc(node.caption).trim(), node.rows);
			else open.push(...Object.values(node).filter(v => typeof v === "object" && v));
		}
	}
	return out;
}

/** The last number of a cell: "1,100" is 1100, and "0 or 10" is 10. */
function number (cell) {
	const found = typeof cell === "number" ? [String(cell)] : typeof cell === "string" ? cell.replace(/(\d),(?=\d{3})/g, "$1").match(/\d+/g) : null;
	const n = Number(found?.at(-1));
	return found && Number.isSafeInteger(n) && n <= 1e7 ? n : null;
}

/** One row of `width` numbers for each level from 1 to 20. */
function perLevel (rows, width) {
	const out = [];
	for (const row of list(rows)) {
		const level = number(list(row)[0]);
		const values = list(row).slice(1, width + 1).map(number);
		if (level === out.length + 1 && values.length === width && values.every(n => n > 0)) out.push(values);
	}
	return out.length === LEVELS ? out : null;
}

/**
 * The experience points of the levels 1 to 20, or null. The books print the columns in another order: the level counts
 * from 1, and the points start at 0 and always grow.
 */
function levelSteps (rows) {
	const cells = list(rows).slice(0, LEVELS).map(row => list(row).map(number));
	const columns = (cells[0] || []).map((_, i) => cells.map(row => row[i]));
	const steps = columns.find(c => c[0] === 0 && c.every((n, i) => n != null && (!i || n > c[i - 1])));
	return cells.length === LEVELS && columns.some(c => c.every((n, i) => n === i + 1)) && steps ? steps : null;
}

/** The experience points of each level for both rules versions. Without the book of one version, the other one counts. */
export function levelXp ({xphb, phb}) {
	const [one, classic] = [xphb, phb].map(book => levelSteps(tablesOf(book).get("character advancement")));
	return {2024: one || classic, 2014: classic || one};
}

/** [[CR, XP]]. Some books print two pairs side by side. */
function xpByCr (rows) {
	const out = new Map();
	for (const row of list(rows)) {
		for (let i = 0; i + 1 < list(row).length; i += 2) {
			const cr = String(row[i]).trim();
			const xp = number(row[i + 1]);
			if (CR_RE.test(cr) && xp != null) out.set(cr, xp);
		}
	}
	return out.size >= 10 ? [...out] : null;
}

/** [[from this number of monsters, factor]] */
function multipliers (rows) {
	const out = [];
	for (const row of list(rows)) {
		const from = /^\d+/.exec(String(list(row)[0]).trim())?.[0];
		const factor = /\d+(?:\.\d+)?/.exec(String(list(row)[1]))?.[0];
		if (from && factor) out.push([Number(from), Number(factor)]);
	}
	return out.length >= 3 && out[0][0] === 1 && out.every(([n], i) => !i || n > out[i - 1][0]) ? out : null;
}

/** How many magic items a group finds in a range of levels: [{from, to, counts: common to legendary}]. */
function itemsByTier (rows) {
	const out = [];
	for (const row of list(rows)) {
		const range = /^(\d+)\D+(\d+)/.exec(String(list(row)[0]).trim());
		const counts = list(row).slice(1, 6).map(number);
		if (range && counts.length === 5 && counts.every(n => n != null)) out.push({from: Number(range[1]), to: Number(range[2]), counts});
	}
	return out.length ? out : null;
}

// ----- Treasure -----

const range = r => [number(r.min) ?? 1, number(r.max ?? r.min) ?? 1];

/** An amount such as "8d6*100" that the client can roll, or null. */
function amount (v) {
	const text = typeof v === "string" ? v.replace(/\s+/g, "") : "";
	const dice = AMOUNT_RE.exec(text)?.[1];
	try {
		return dice && parseDice(dice) ? text : null;
	} catch {
		return null; // for example a die with one side
	}
}

function coins (raw) {
	const out = {};
	if (isObj(raw)) for (const coin of COINS) if (Object.hasOwn(raw, coin) && amount(raw[coin])) out[coin] = amount(raw[coin]);
	return out;
}

/** The first item of a text as "Name|source". A text without a tag, such as "Chain Mail of Resistance", stays a name. */
function itemRef (text) {
	if (typeof text !== "string") return null;
	const tag = /\{@item ([^{}|]{1,120})(?:\|([^{}|]{0,40}))?/.exec(text);
	const [name, source] = tag ? [tag[1], tag[2] || "DMG"] : text.split("|");
	const clean = String(name).replace(/[{}@]/g, "").trim().slice(0, 80);
	return clean ? (source ? `${clean}|${source.trim().slice(0, 40)}` : clean) : null;
}

const refs = v => list(v).map(itemRef).filter(Boolean).slice(0, 200);

/** The items of a small table inside a row. A range of numbers counts as often as it is long, at most 20 times. */
function smallTable (rows) {
	return rows.slice(0, 50).flatMap(r => {
		const ref = isObj(r) ? itemRef(r.item) : null;
		if (!ref) return [];
		const [from, to] = range(r);
		return Array(Math.max(1, Math.min(20, to - from + 1))).fill(ref);
	});
}

/** What one row of a magic item table gives: one of `items`, a magic form of a common item (`variants`), or any item of a `rarity`. */
function pickOf (row, membersOf) {
	const choose = isObj(row.choose) ? row.choose : {};
	const rarity = isObj(choose.fromMatching) && typeof choose.fromMatching.rarity === "string" ? lc(choose.fromMatching.rarity).slice(0, 20) : null;
	if (rarity) return {rarity};
	if (Array.isArray(choose.fromGeneric)) return {variants: refs(choose.fromGeneric)};
	if (Array.isArray(choose.fromItems)) return {items: refs(choose.fromItems)};
	if (Array.isArray(choose.fromGroup)) return {items: refs(choose.fromGroup).flatMap(membersOf)};
	if (Array.isArray(row.table)) return {items: smallTable(row.table)};
	const ref = itemRef(row.item);
	const members = ref ? membersOf(ref) : [];
	return {items: members.length ? members : ref ? [ref] : []};
}

function treasure (loot, {membersOf, allows}) {
	const out = {};
	const editionOf = t => (isObj(t) && Array.isArray(t.table) && allows.source(t.source) ? EDITIONS.get(lc(t.source)) : null);
	const part = edition => (out[edition] ||= {individual: [], hoard: [], gems: [], art: [], magic: []});
	const pile = v => (isObj(v) && number(v.type) != null && amount(v.amount) ? [number(v.type), amount(v.amount)] : null);
	const magic = v => list(v)
		.filter(m => isObj(m) && typeof m.type === "string" && amount(m.amount))
		.map(m => [m.type.slice(0, 40), amount(m.amount)]);

	for (const t of list(loot?.individual)) {
		if (!editionOf(t)) continue;
		part(editionOf(t)).individual.push({
			min: number(t.crMin) ?? 0, max: number(t.crMax) ?? 30,
			rows: t.table.filter(isObj).map(r => [...range(r), coins(r.coins)]),
		});
	}
	for (const t of list(loot?.hoard)) {
		if (!editionOf(t)) continue;
		part(editionOf(t)).hoard.push({
			min: number(t.crMin) ?? 0, max: number(t.crMax) ?? 30, coins: coins(t.coins),
			rows: t.table.filter(isObj).map(r => [...range(r), {gems: pile(r.gems), art: pile(r.artObjects), magic: magic(r.magicItems)}]),
		});
	}
	for (const [key, raw] of [["gems", loot?.gems], ["art", loot?.artObjects]]) {
		for (const t of list(raw)) {
			if (!editionOf(t) || !(number(t.type) > 0)) continue;
			part(editionOf(t))[key].push([number(t.type), refs(t.table).filter(allows.itemOf(t.source))]);
		}
	}
	for (const t of list(loot?.magicItems)) {
		if (!editionOf(t) || typeof t.type !== "string") continue;
		const rows = [];
		for (const row of t.table.filter(isObj)) {
			const pick = pickOf(row, membersOf);
			for (const key of ["items", "variants"]) if (pick[key]) pick[key] = pick[key].filter(allows.itemOf(t.source));
			if (pick.rarity || pick.items?.length || pick.variants?.length) rows.push([...range(row), pick]);
		}
		part(editionOf(t)).magic.push([t.type.slice(0, 40), rows]);
	}
	return out;
}

/**
 * @param {{xdmg?: object, dmg?: object, xmm?: object, loot?: object, itemGroups?: object[]}} files the raw files, or null
 * @param {{allowSource: (id: string) => boolean, blocks: (kind: string, entry: object) => boolean}} policy the blocks of the admin
 */
export function buildGameTables ({xdmg, dmg, xmm, loot, itemGroups = []}, policy) {
	const [new2024, old2014, monsters] = [xdmg, dmg, xmm].map(tablesOf);
	const groups = new Map(list(itemGroups).filter(g => typeof g?.name === "string").map(g => [`${lc(g.name)}|${lc(g.source)}`, g]));
	// An item without a source is one of the DMG, as everywhere in the data.
	const full = ref => (ref.includes("|") ? ref : `${ref}|DMG`);
	const membersOf = ref => refs(groups.get(lc(full(ref)))?.items).map(full);
	const allows = {
		source: id => typeof id === "string" && policy.allowSource(id),
		// A name without a source is an item of the book that has the table.
		itemOf: book => ref => {
			const [name, source = book] = ref.split("|");
			return policy.allowSource(source) && !["item", "baseitem"].some(kind => policy.blocks(kind, {name, source}));
		},
	};
	return {
		xp: xpByCr(monsters.get(XP_TABLE) || old2014.get(XP_TABLE)),
		budget: {2024: perLevel(new2024.get("xp budget per character"), 3), 2014: perLevel(old2014.get("xp thresholds by character level"), 4)},
		multipliers: multipliers(old2014.get("encounter multipliers")),
		itemsByTier: itemsByTier(new2024.get("magic items awarded by level")),
		loot: treasure(loot, {membersOf, allows}),
	};
}
