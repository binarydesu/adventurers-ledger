// Party treasury: coins, loot items and a short history. Pure functions, no server or client code.
// The server validates every request with these functions and applies claims to character documents.
// All input is untrusted: the parse functions accept only known keys and fixed limits.

export const COINS = Object.freeze(["cp", "sp", "ep", "gp", "pp"]);

export const TREASURY_LIMITS = Object.freeze({
	items: 200,
	history: 100,
	name: 80,
	note: 500,
	itemQty: 99999,
	coin: 1e9,
	key: 200,
	inventory: 500, // same as LIMITS.inventory in shared/character.js
});

// Control characters and bidirectional overrides have no place in names. Notes may have line breaks.
const NAME_BAD_RE = /[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/;
const NOTE_BAD_RE = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/;
const KEY_BAD_RE = /[\u0000-\u001f<>]/;

export class TreasuryError extends Error {
	constructor (message, {status = 400, code = "invalid"} = {}) {
		super(message);
		this.status = status;
		this.code = code;
	}
}

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

export function emptyCoins () {
	return {cp: 0, sp: 0, ep: 0, gp: 0, pp: 0};
}

export function newTreasury () {
	return {coins: emptyCoins(), items: [], history: [], version: 1};
}

/** A stored party may have no treasury yet. */
export function ensureTreasury (party) {
	if (!isObj(party.treasury)) party.treasury = newTreasury();
	return party.treasury;
}

/** The part of the treasury that the server sends to the party. */
export function treasuryView (treasury) {
	return {coins: {...treasury.coins}, items: treasury.items.map(i => ({...i})), history: treasury.history.map(h => ({...h})), version: treasury.version};
}

function safeInt (v, min, max, label) {
	if (typeof v !== "number" || !Number.isSafeInteger(v)) throw new TreasuryError(`${label} must be a whole number`);
	if (v < min || v > max) throw new TreasuryError(`${label} must be between ${min} and ${max}`);
	return v;
}

/**
 * Coin amounts from a request: an object with the keys cp, sp, ep, gp and pp. Other keys are an error.
 * `signed` allows negative numbers (a change by the DM). At least one amount must differ from zero.
 */
export function parseCoins (input, {signed = false} = {}) {
	if (!isObj(input)) throw new TreasuryError("coins must be an object");
	const keys = Object.keys(input);
	if (keys.length > COINS.length) throw new TreasuryError("unknown coin type");
	for (const k of keys) if (!COINS.includes(k)) throw new TreasuryError("unknown coin type");
	const out = emptyCoins();
	let any = false;
	for (const k of COINS) {
		if (!keys.includes(k) || input[k] == null) continue;
		out[k] = safeInt(input[k], signed ? -TREASURY_LIMITS.coin : 0, TREASURY_LIMITS.coin, k);
		if (out[k] !== 0) any = true;
	}
	if (!any) throw new TreasuryError("enter at least one coin amount");
	return out;
}

/** Add a signed change to coins. Returns new coins. A result below zero or above the limit is an error. */
export function addCoins (coins, delta, {status = 400, code = "invalid"} = {}) {
	const out = emptyCoins();
	for (const k of COINS) {
		const n = (coins[k] || 0) + (delta[k] || 0);
		if (n < 0) throw new TreasuryError(`not enough ${k}`, {status, code});
		if (n > TREASURY_LIMITS.coin) throw new TreasuryError(`too many ${k}`);
		out[k] = n;
	}
	return out;
}

export function negateCoins (coins) {
	const out = emptyCoins();
	for (const k of COINS) out[k] = -(coins[k] || 0);
	return out;
}

function parseName (v) {
	if (typeof v !== "string") throw new TreasuryError("name must be text");
	const name = v.trim();
	if (!name || name.length > TREASURY_LIMITS.name) throw new TreasuryError(`name must have 1 to ${TREASURY_LIMITS.name} characters`);
	if (NAME_BAD_RE.test(name)) throw new TreasuryError("name has invalid characters");
	return name;
}

function parseNote (v) {
	if (v == null || v === "") return null;
	if (typeof v !== "string" || v.length > TREASURY_LIMITS.note) throw new TreasuryError(`note must have at most ${TREASURY_LIMITS.note} characters`);
	if (NOTE_BAD_RE.test(v)) throw new TreasuryError("note has invalid characters");
	return v;
}

/** The key of an item in the runtime item index, for example "longsword|xphb". Same rule as in shared/character.js. */
function parseKey (v) {
	if (v == null || v === "") return null;
	if (typeof v !== "string" || v.length > TREASURY_LIMITS.key || KEY_BAD_RE.test(v)) throw new TreasuryError("invalid item key");
	return v.toLowerCase();
}

/** A new loot item. `id` comes from the caller (the server makes it). */
export function parseNewItem (input, id) {
	if (!isObj(input)) throw new TreasuryError("item must be an object");
	return {
		id,
		name: parseName(input.name),
		qty: safeInt(input.qty ?? 1, 1, TREASURY_LIMITS.itemQty, "quantity"),
		note: parseNote(input.note),
		key: parseKey(input.key),
	};
}

/** Changes to an item. Only the fields in the request change. */
export function applyItemPatch (item, input) {
	if (!isObj(input)) throw new TreasuryError("item must be an object");
	const next = {...item};
	if (Object.hasOwn(input, "name")) next.name = parseName(input.name);
	if (Object.hasOwn(input, "qty")) next.qty = safeInt(input.qty, 1, TREASURY_LIMITS.itemQty, "quantity");
	if (Object.hasOwn(input, "note")) next.note = parseNote(input.note);
	if (Object.hasOwn(input, "key")) next.key = parseKey(input.key);
	return next;
}

/** Add an entry to the history and keep the last 100. */
export function pushHistory (treasury, entry) {
	treasury.history.push(entry);
	if (treasury.history.length > TREASURY_LIMITS.history) treasury.history = treasury.history.slice(-TREASURY_LIMITS.history);
}

/** Split each coin type evenly among n members. The rest stays in the treasury. */
export function splitCoins (coins, n) {
	const share = emptyCoins();
	const rest = emptyCoins();
	for (const k of COINS) {
		share[k] = Math.floor((coins[k] || 0) / n);
		rest[k] = (coins[k] || 0) - share[k] * n;
	}
	return {share, rest};
}

export const hasCoins = coins => COINS.some(k => coins[k] > 0);

/** The character with more coins. Input is not changed. */
export function creditCoins (charData, coins) {
	const next = structuredClone(charData);
	const cur = isObj(next.currency) ? next.currency : emptyCoins();
	for (const k of COINS) {
		const n = (cur[k] || 0) + (coins[k] || 0);
		if (n > TREASURY_LIMITS.coin) throw new TreasuryError(`the character cannot carry that many ${k}`);
		cur[k] = n;
	}
	next.currency = cur;
	return next;
}

/**
 * The character with `qty` of a loot item in its inventory. Input is not changed.
 * An item with a key from the item index becomes a normal entry (and joins an entry of the same item).
 * An item without a key becomes a custom item with the note as its description.
 */
export function creditItem (charData, item, qty, entryId) {
	const next = structuredClone(charData);
	const inv = Array.isArray(next.inventory) ? next.inventory : [];
	if (item.key) {
		const same = inv.find(e => e.ref === item.key && !e.custom && !e.variant);
		if (same) {
			const n = (same.qty ?? 1) + qty;
			if (n > TREASURY_LIMITS.itemQty) throw new TreasuryError("the character cannot carry that many");
			same.qty = n;
			next.inventory = inv;
			return next;
		}
	}
	if (inv.length >= TREASURY_LIMITS.inventory) throw new TreasuryError("the inventory of the character is full");
	if (item.key) inv.push({id: entryId, ref: item.key, qty, equipped: false, attuned: false, notes: item.note});
	else inv.push({id: entryId, custom: {name: item.name, description: item.note}, qty, equipped: false, attuned: false, notes: null});
	next.inventory = inv;
	return next;
}
