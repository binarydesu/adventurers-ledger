// Buying equipment. All sums are in copper pieces, which is also how the 5etools data gives item values.
// Pure functions: they return changed copies and never change what they get.
import {isChanged} from "./own-items.js";
import {newItemId} from "./item-id.js";
import {removeEntries} from "./bags.js";

export const COIN_VALUES = {cp: 1, sp: 10, ep: 50, gp: 100, pp: 1000};
const COINS = Object.keys(COIN_VALUES); // From the smallest to the largest.

const count = (currency, coin) => Math.max(0, Math.trunc(Number(currency?.[coin]) || 0));
const purse = currency => Object.fromEntries(COINS.map(coin => [coin, count(currency, coin)]));

export const walletCp = currency => COINS.reduce((sum, coin) => sum + count(currency, coin) * COIN_VALUES[coin], 0);

/** Add an amount in gold, silver and copper pieces. */
export function receive (currency, cp) {
	const out = purse(currency);
	const amount = Math.max(0, Math.trunc(cp));
	out.gp += Math.floor(amount / 100);
	out.sp += Math.floor((amount % 100) / 10);
	out.cp += amount % 10;
	return out;
}

// As at a counter: gold, silver and copper first. Electrum and platinum only when those do not fit.
const PAY_ORDER = ["gp", "sp", "cp", "ep", "pp"];

/** Take an amount from the coins, or null when they are not enough. */
export function pay (currency, cp) {
	let rest = Math.max(0, Math.trunc(cp));
	if (rest > walletCp(currency)) return null;
	const out = purse(currency);
	for (const coin of PAY_ORDER) {
		const used = Math.min(out[coin], Math.floor(rest / COIN_VALUES[coin]));
		out[coin] -= used;
		rest -= used * COIN_VALUES[coin];
	}
	if (!rest) return out;
	// Every coin that is left is worth more than the rest: change the smallest of them.
	const coin = COINS.find(c => out[c] > 0 && COIN_VALUES[c] > rest);
	out[coin] -= 1;
	return receive(out, COIN_VALUES[coin] - rest);
}

/** The price of an item in copper pieces, or null when the data gives none. */
export function priceOf (item) {
	const value = item?.value;
	return typeof value === "number" && Number.isFinite(value) && value >= 1 ? Math.round(value) : null;
}

const LATER_AGES = new Set(["renaissance", "modern", "futuristic"]);

/**
 * Is an item on sale for a character of a ruleset? It needs a price. Treasure (gems, art, coins) and goods of
 * later ages stay out. Many items of the 2024 books carry no edition mark, so the reprint and the year of the
 * source count too. `exists(uid)` tells whether the data has an item, `yearOf(source)` gives "2014" or "2024".
 */
export function forSale (item, {ruleset, exists, yearOf}) {
	if (priceOf(item) == null || LATER_AGES.has(item.age) || String(item.type || "").startsWith("$")) return false;
	if (ruleset === "2024") {
		if (item.edition === "classic") return false;
		return item.edition === "one" || !(item.reprintedAs || []).some(r => {
			const uid = typeof r === "string" ? r : r?.uid;
			return uid ? exists(uid) : false;
		});
	}
	if (item.edition === "one") return false;
	return item.edition === "classic" || yearOf(item.source) !== "2024";
}

export function formatCp (cp) {
	const parts = Object.entries(receive(null, cp)).filter(([, n]) => n).map(([coin, n]) => `${n} ${coin}`);
	return parts.reverse().join(" ") || "0 gp";
}

/**
 * Buy one item. With `entryId` (an entry that this shop visit made) the entry grows by one. Returns
 * {char, entryId}, or null when the money is not enough. A purchase never joins another entry.
 */
export function buy (char, ref, price, {entryId} = {}) {
	const currency = pay(char.currency, price);
	if (!currency) return null;
	const inventory = [...(char.inventory || [])];
	// A scroll that has a spell by now, or an item with a name or weight of its own, is another thing than a new one.
	const at = inventory.findIndex(e => e.id === entryId && e.ref === ref && !e.spell && !isChanged(e));
	let id = entryId;
	if (at >= 0) inventory[at] = {...inventory[at], qty: inventory[at].qty + 1};
	else {
		id = newItemId();
		inventory.push({id, ref, qty: 1, equipped: false, attuned: false});
	}
	return {char: {...char, inventory, currency}, entryId: id};
}

/** Return one item of an entry for the full price. Returns the changed character, or null when it is gone. */
export function giveBack (char, entryId, price) {
	const entry = (char.inventory || []).find(e => e.id === entryId);
	if (!entry || entry.qty < 1) return null;
	const inventory = entry.qty > 1
		? char.inventory.map(e => (e.id === entryId ? {...e, qty: e.qty - 1} : e))
		: removeEntries(char.inventory, [entryId]);
	return {...char, inventory, currency: receive(char.currency, price)};
}
