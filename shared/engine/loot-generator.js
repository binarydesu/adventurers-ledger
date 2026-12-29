// Suggestions for treasure from the tables of the books (server/data/game-tables.js): what single monsters carry, and
// hoards with gems, art objects and magic items. The result has the form of a prepared loot drop, so the game master
// can change all of it.
import {entKey} from "../util.js";
import {cryptoRandInt, rollDice} from "../dice.js";
import {resolveItem, variantName} from "./items.js";

const lc = s => String(s ?? "").toLowerCase();

export const THEMES = ["arcana", "armaments", "implements", "relics"];
/** Themes that pay a part of the coins in gems or art objects. */
const GOODS = new Map([["arcana", "gems"], ["relics", "art"]]);
const COINS = ["cp", "sp", "ep", "gp", "pp"];

/** "8d6*1000" or "1d4-1". Never less than 0. */
export function rollAmount (text, rand = cryptoRandInt) {
	const [dice, factor] = String(text).split("*");
	return Math.max(0, rollDice(dice, {rand}).total) * (Number(factor) || 1);
}

/** The tables for a ruleset, or those of the other one when the data has only these. */
export function lootTables (tables, ruleset) {
	const loot = tables?.loot || {};
	return loot[ruleset] || loot[ruleset === "2024" ? "2014" : "2024"] || null;
}

const byCr = (list, cr) => list.find(t => cr >= t.min && cr <= t.max) || (cr > 0 ? list.at(-1) : list[0]) || null;

function rowOf (rows, rand) {
	const roll = rand(100);
	return rows.find(([min, max]) => roll >= min && roll <= max)?.[2] ?? null;
}

/** Whether an item has a value that `want` names: one value or a list, a text in any case. */
function hasValue (item, key, want) {
	const isSame = (have, w) => w === have || (typeof w === "string" && lc(w) === lc(String(have ?? "")));
	return [item[key]].flat().some(have => [want].flat().some(w => isSame(have, w)));
}

const matches = (item, needs) => Object.entries(needs).every(([key, want]) => hasValue(item, key, want));

/** Whether an item of the data can be in the loot of a ruleset. One without an edition belongs to both. */
const itemFits = (item, ruleset) => (ruleset === "2024" ? item.edition !== "classic" : item.edition !== "one");

/** Common items that a magic form such as "+1 Weapon" can have. */
export function basesFor (idx, variant, ruleset) {
	const requires = (variant.requires || []).filter(r => r && typeof r === "object");
	const excludes = variant.excludes && typeof variant.excludes === "object" ? Object.entries(variant.excludes) : [];
	const isBase = item => requires.some(r => matches(item, r)) && !excludes.some(([key, value]) => hasValue(item, key, value));
	return [...idx.baseitems.values()].filter(item => itemFits(item, ruleset) && isBase(item));
}

/** Whether a magic form belongs to a ruleset. One without an edition belongs to both. */
export const formFits = (variant, ruleset) => !variant.edition || (ruleset === "2024" ? variant.edition === "one" : variant.edition !== "one");

const allForms = new WeakMap();
/** Every common item in every magic form that it can have: [{name, variant, base, source}], for the search of the DM. */
export function magicForms (idx, ruleset) {
	const have = allForms.get(idx) || new Map();
	allForms.set(idx, have);
	if (!have.has(ruleset)) {
		const forms = [];
		for (const [key, variant] of idx.magicvariants) {
			if (!formFits(variant, ruleset)) continue;
			const source = variant.inherits?.source || variant.source;
			for (const base of basesFor(idx, variant, ruleset)) {
				forms.push({name: variantName(base, variant), variant: key, base: entKey(base.name, base.source), source});
			}
		}
		have.set(ruleset, forms);
	}
	return have.get(ruleset);
}

/** The magic forms of common items by their full name, such as "+1 shield" or "chain mail of fire resistance". */
const composedNames = new WeakMap();
function byFullName (idx, ruleset, name) {
	const have = composedNames.get(idx) || new Map();
	composedNames.set(idx, have);
	if (!have.has(ruleset)) {
		const names = new Map();
		const core = ruleset === "2024" ? "xdmg" : "dmg";
		for (const [key, variant] of idx.magicvariants) {
			if (!key.endsWith(`|${core}`)) continue;
			for (const base of basesFor(idx, variant, ruleset)) {
				const made = {variant: key, base: entKey(base.name, base.source)};
				// Homebrew can have the name of an official item. That item comes first, whatever the order of the data.
				const order = `${variant._brew ? 1 : 0}${base._brew ? 1 : 0}|${made.variant}|${made.base}`;
				const name = lc(variantName(base, variant));
				if (!names.has(name) || order < names.get(name).order) names.set(name, {made, order});
			}
		}
		have.set(ruleset, names);
	}
	return have.get(ruleset).get(lc(name))?.made || null;
}

/** An entry for "Name|source": linked to the item when the data has it, otherwise only the name. */
function entryOf (idx, ref) {
	const [name, source] = ref.split("|");
	const key = source ? entKey(name, source) : null;
	const item = key ? idx?.items.get(key) || idx?.baseitems.get(key) : null;
	return item ? {name: String(item.name).slice(0, 80), key: entKey(item.name, item.source)} : {name, key: null};
}

/**
 * @param {{tables: object, ruleset: string, idx: object, allowSource?: (id: string) => boolean, rand?: Function}} base
 */
function generator ({tables, ruleset, idx, allowSource = () => true, rand = cryptoRandInt}) {
	const loot = lootTables(tables, ruleset);
	const coins = Object.fromEntries(COINS.map(c => [c, 0]));
	const entries = new Map();
	const pick = list => list[rand(list.length) - 1];
	const add = (entry, qty = 1) => {
		const id = `${entry.key || entry.variant || ""}|${entry.base || ""}|${entry.name}|${entry.note || ""}`;
		const have = entries.get(id);
		if (have) have.qty += qty;
		else entries.set(id, {note: null, ...entry, qty});
	};
	const pay = table => {
		for (const coin of COINS) if (table?.[coin]) coins[coin] += rollAmount(table[coin], rand);
	};
	/** `n` pieces of a kind of gem or art object. More pieces are of up to three sorts. */
	const goods = (kind, value, n) => {
		const list = loot[kind].find(([worth]) => worth === value)?.[1] || [];
		if (!list.length || n < 1) return false;
		const sorts = Array.from({length: Math.min(3, n)}, () => entryOf(idx, pick(list)));
		for (let i = 0; i < n; i++) add({...sorts[i % sorts.length], note: `${value} gp`});
		return true;
	};
	const ofRarity = rarity => {
		const items = [...(idx?.items.values() || [])];
		const list = items.filter(it => lc(it.rarity || "") === rarity && allowSource(it.source) && itemFits(it, ruleset));
		if (!list.length) return null;
		const item = pick(list);
		return entryOf(idx, `${item.name}|${item.source}`);
	};
	/** A magic form of a common item, for example a "+1 Longsword" for "+1 Weapon". */
	const variantOf = ref => {
		const [name, source] = ref.split("|");
		const key = entKey(name, source || "DMG");
		const variant = idx?.magicvariants.get(key);
		const bases = variant ? basesFor(idx, variant, ruleset) : [];
		if (!bases.length) return null;
		const base = pick(bases);
		const made = {variant: key, base: entKey(base.name, base.source)};
		return {name: String(resolveItem(idx, made)?.name || name).slice(0, 80), ...made};
	};
	const magicRow = type => loot.magic.find(([id]) => id === type)?.[1] || null;
	const magicItem = (type, theme, depth = 0) => {
		const rows = magicRow(type);
		// A row that the admin blocked leaves a gap in the table, so a second roll can be necessary.
		for (let tries = 0; rows?.length && tries < 20; tries++) {
			const row = rowOf(rows, rand);
			if (!row) continue;
			if (row.rarity) {
				const themed = `${theme || pick(THEMES)}.${row.rarity}`;
				return magicRow(themed)?.length && depth < 2 ? magicItem(themed, theme, depth + 1) : ofRarity(row.rarity);
			}
			const ref = pick(row.items?.length ? row.items : row.variants);
			const plain = entryOf(idx, ref);
			if (plain.key) return plain;
			const made = idx ? byFullName(idx, ruleset, plain.name) : null;
			return made ? {name: plain.name, ...made} : variantOf(ref) || plain;
		}
		return null;
	};
	return {loot, coins, entries, pick, pay, add, goods, magicItem, done: theme => ({theme, coins, entries: [...entries.values()].slice(0, 100)})};
}

/** What the monsters have on them. `monsters` are [{cr (a number), count}], already without those that carry nothing. */
export function carriedLoot (base, monsters) {
	const g = generator(base);
	if (!g.loot) return null;
	for (const m of monsters) {
		const table = byCr(g.loot.individual, m.cr);
		for (let i = 0; table && i < Math.min(60, m.count); i++) g.pay(rowOf(table.rows, base.rand || cryptoRandInt));
	}
	return g.done(null);
}

/** A hoard for a challenge rating. `level` is the level of the group: it decides how rare the items are. */
export function hoardLoot (base, {cr, level, theme = null}) {
	const rand = base.rand || cryptoRandInt;
	const g = generator(base);
	const table = g.loot ? byCr(g.loot.hoard, cr) : null;
	if (!table) return null;
	const themed = g.loot.magic.some(([id]) => id.startsWith("arcana."));
	const shown = themed ? theme || g.pick(THEMES) : null;
	g.pay(table.coins);
	const row = rowOf(table.rows, rand);
	for (const kind of ["gems", "art"]) if (row?.[kind]) g.goods(kind, row[kind][0], rollAmount(row[kind][1], rand));
	// The tables of 2024 give only gold. The theme says what a part of it looks like.
	const kind = GOODS.get(shown);
	if (kind && !row?.gems && !row?.art) {
		const half = Math.floor(g.coins.gp / 2);
		const worth = g.loot[kind].map(([value]) => value).filter(v => v * 2 <= half).sort((a, b) => b - a)[0];
		if (worth) {
			const n = Math.min(10, Math.floor(half / worth));
			if (g.goods(kind, worth, n)) g.coins.gp -= n * worth;
		}
	}
	for (const [type, amount] of row?.magic || []) {
		const byLevel = g.loot.magic.map(([id]) => id).find(id => {
			const m = /^byLevel\.(\d+)-(\d+)$/.exec(id);
			return m && level >= Number(m[1]) && level <= Number(m[2]);
		});
		const id = type === "randomByLevel" ? byLevel : type;
		for (let i = rollAmount(amount, rand); id && i > 0; i--) {
			const item = g.magicItem(id, shown);
			if (item) g.add(item);
		}
	}
	return g.done(shown);
}
