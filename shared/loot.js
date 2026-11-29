// Loot drops: the game master prepares loot (coins, items, bags) and later drops all of it, or single
// entries, into the party treasury. Pure functions. The server keeps prepared drops away from the players.

import {TreasuryError, TREASURY_LIMITS, COINS, parseName, parseCoins, parseEntry, emptyCoins, addCoins, hasCoins, copyEntry, countEntries} from "./treasury.js";

export const LOOT_LIMITS = Object.freeze({
	drops: 30,
	entries: 100, // items and bags in one drop
	total: 500, // all entries of all drops of a party, with the contents of the bags
});

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

/** Coins of a drop. Unlike a change of the treasury, a drop may have none. */
function parseDropCoins (input) {
	if (input == null) return emptyCoins();
	if (isObj(input) && Object.keys(input).every(k => COINS.includes(k) && (input[k] == null || input[k] === 0))) return emptyCoins();
	return parseCoins(input);
}

/**
 * A whole prepared drop from a request or a backup. An entry keeps its id when `isId` accepts it and no
 * other entry has it. Every other entry gets a new one from `newId`.
 */
export function parseDrop (input, {id, version, newId, isId}) {
	if (!isObj(input)) throw new TreasuryError("loot drop must be an object");
	const list = input.entries ?? [];
	if (!Array.isArray(list)) throw new TreasuryError("entries must be a list");
	if (list.length > LOOT_LIMITS.entries) throw new TreasuryError(`a loot drop holds at most ${LOOT_LIMITS.entries} entries`);
	const used = new Set();
	const idOf = raw => {
		let next = isId(raw.id) && !used.has(raw.id) ? raw.id : newId();
		while (used.has(next)) next = newId();
		used.add(next);
		return next;
	};
	return {id, version, name: parseName(input.name), coins: parseDropCoins(input.coins), entries: list.map(e => parseEntry(e, idOf))};
}

/**
 * Move loot into the treasury: one entry (`entryId`), only the coins (`coins: true`), or everything.
 * Returns the new coins and items of the treasury, what moved, and the drop that stays (null when empty).
 * Input is not changed.
 */
export function releaseFromDrop (treasury, drop, {entryId = null, coins = false} = {}) {
	let entries;
	if (entryId != null) {
		entries = drop.entries.filter(e => e.id === entryId);
		if (!entries.length) throw new TreasuryError("This entry is no longer in the loot drop", {status: 409, code: "conflict"});
	} else entries = coins ? [] : drop.entries;
	const money = entryId != null ? emptyCoins() : {...emptyCoins(), ...drop.coins};
	if (!entries.length && !hasCoins(money)) throw new TreasuryError("there is nothing to drop");

	const items = [...treasury.items.map(copyEntry), ...entries.map(copyEntry)];
	if (entries.length && (items.length > TREASURY_LIMITS.items || countEntries(items) > TREASURY_LIMITS.entries)) {
		throw new TreasuryError(`the treasury holds at most ${TREASURY_LIMITS.items} entries and ${TREASURY_LIMITS.entries} items with the contents of bags`);
	}
	const left = {
		...drop,
		coins: hasCoins(money) ? emptyCoins() : {...drop.coins},
		entries: drop.entries.filter(e => !entries.includes(e)),
	};
	return {
		coins: addCoins(treasury.coins, money),
		items,
		released: {coins: money, entries},
		drop: left.entries.length || hasCoins(left.coins) ? left : null,
	};
}

/** The entries of a drop as one short line for the history, for example "2 x Ruby, Pouch (2 inside)". */
export function describeEntries (entries, max = 200) {
	const text = entries.map(e => (e.contents ? `${e.name} (${e.contents.length} inside)` : e.qty > 1 ? `${e.qty} x ${e.name}` : e.name)).join(", ");
	return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

/** All entries of all drops, with the contents of the bags. */
export function countDropEntries (drops) {
	return drops.reduce((sum, d) => sum + countEntries(d.entries), 0);
}
