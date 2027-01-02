// Party treasury: coins, loot items and a short history. Pure functions, no server or client code.
// The server validates every request with these functions and applies claims to character documents.
// All input is untrusted: the parse functions accept only known keys and fixed limits.

import {repairContainers} from "./engine/bags.js";
import {spentCharges, withCharges, withoutCharges} from "./engine/counters.js";
import {parseItemRules} from "./engine/item-rules.js";
import {cleanWeight, isChanged} from "./engine/own-items.js";
import {cleanLine, isLine, isText} from "./text-rules.js";

export const COINS = Object.freeze(["cp", "sp", "ep", "gp", "pp"]);

export const TREASURY_LIMITS = Object.freeze({
	items: 200,
	bagContents: 50,
	entries: 400, // items and the contents of bags together
	history: 100,
	name: 80,
	note: 500,
	itemQty: 99999,
	coin: 1e9,
	key: 200,
	inventory: 500, // same as LIMITS.inventory in shared/character.js
});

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

/** A copy of an item or of a bag with its contents. */
export function copyEntry (entry) {
	return entry.contents ? {...entry, contents: entry.contents.map(c => ({...c}))} : {...entry};
}

/** The part of the treasury that the server sends to the party. */
export function treasuryView (treasury) {
	return {coins: {...treasury.coins}, items: treasury.items.map(copyEntry), history: treasury.history.map(h => ({...h})), version: treasury.version};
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

export function parseName (v) {
	if (typeof v !== "string") throw new TreasuryError("name must be text");
	const name = v.trim();
	if (!name || name.length > TREASURY_LIMITS.name) throw new TreasuryError(`name must have 1 to ${TREASURY_LIMITS.name} characters`);
	if (!isLine(name)) throw new TreasuryError("name has invalid characters");
	return name;
}

function parseNote (v) {
	if (v == null || v === "") return null;
	if (typeof v !== "string" || v.length > TREASURY_LIMITS.note) throw new TreasuryError(`note must have at most ${TREASURY_LIMITS.note} characters`);
	if (!isText(v)) throw new TreasuryError("note has invalid characters");
	return v;
}

function parseWeight (v) {
	const weight = typeof v === "number" ? cleanWeight(v) : null;
	if (weight === null) throw new TreasuryError("weight must be a number from 0 to 9999");
	return weight;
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
	const item = {
		id,
		name: parseName(input.name),
		qty: safeInt(input.qty ?? 1, 1, TREASURY_LIMITS.itemQty, "quantity"),
		note: parseNote(input.note),
		key: parseKey(input.key),
	};
	// The next fields are there only on items that need them.
	// The spell of a spell scroll, or of another item that holds a spell of choice. An own item has none.
	const spell = item.key || input.variant ? parseKey(input.spell) : null;
	if (spell) item.spell = spell;
	if (!item.key && (input.variant || input.base)) {
		// A magic variant of a base item, for example a "+1 Longsword". It has no key of its own.
		item.variant = parseKey(input.variant);
		item.base = parseKey(input.base);
		if (!item.variant || !item.base) throw new TreasuryError("a magic variant needs a base item");
	} else if (!item.key) {
		if (input.weight) item.weight = parseWeight(input.weight);
		// What an own item does by the rules.
		const rules = parseItemRules(input.rules, message => {
			throw new TreasuryError(message);
		});
		if (rules) item.rules = rules;
	}
	// A name and a weight that the owner gave an item of the data. `renamed` says that `name` is that name.
	if (item.key || item.variant) {
		if (input.renamed === true) item.renamed = true;
		if (input.ownWeight != null) item.ownWeight = parseWeight(input.ownWeight);
	}
	// The spent charges of an item, such as a wand.
	if ((item.key || item.variant || item.rules?.charges) && input.used) item.used = safeInt(input.used, 1, 999, "spent charges");
	return item;
}

/**
 * An item, or a bag: an item with a list "contents". A bag holds items, not further bags.
 * `idOf` gets each raw item and returns the id that it keeps.
 */
export function parseEntry (input, idOf) {
	if (!isObj(input)) throw new TreasuryError("item must be an object");
	const entry = parseNewItem(input, idOf(input));
	if (input.contents == null) return entry;
	if (!Array.isArray(input.contents)) throw new TreasuryError("a bag needs a list of items");
	if (input.contents.length > TREASURY_LIMITS.bagContents) throw new TreasuryError(`a bag holds at most ${TREASURY_LIMITS.bagContents} items`);
	if (entry.qty !== 1) throw new TreasuryError("an entry with contents is one bag");
	entry.contents = input.contents.map(c => {
		if (!isObj(c)) throw new TreasuryError("item must be an object");
		if (c.contents != null) throw new TreasuryError("a bag in a bag is not possible");
		return parseNewItem(c, idOf(c));
	});
	return entry;
}

/** The number of items, with the contents of the bags. */
export function countEntries (items) {
	return items.reduce((sum, i) => sum + 1 + (i.contents?.length || 0), 0);
}

/**
 * Take `qty` of an item out of the list: from the list itself, or from the bag `bagId`. A bag as a whole
 * leaves with its contents. Returns the new list and what was taken. Input is not changed.
 */
export function takeEntry (items, {itemId, bagId = null, qty}) {
	const gone = () => new TreasuryError("This item is no longer in the treasury", {status: 409, code: "conflict"});
	if (bagId != null) {
		const bag = items.find(i => i.id === bagId);
		if (!bag?.contents) throw gone();
		const inner = takeEntry(bag.contents, {itemId, qty});
		return {items: items.map(i => (i === bag ? {...bag, contents: inner.items} : i)), taken: inner.taken, bag};
	}
	const item = items.find(i => i.id === itemId);
	if (!item) throw gone();
	if (typeof qty !== "number" || !Number.isSafeInteger(qty) || qty < 1) throw new TreasuryError("quantity must be a whole number of at least 1");
	if (qty > item.qty) throw new TreasuryError(`Only ${item.qty} left in the treasury`, {status: 409, code: "conflict"});
	const rest = qty === item.qty ? items.filter(i => i !== item) : items.map(i => (i === item ? {...item, qty: item.qty - qty} : i));
	// A stack has one counter. A part that leaves is fresh, and the spent charges stay with the rest.
	const {used, ...fresh} = item;
	return {items: rest, taken: {...(qty < item.qty ? fresh : item), qty}, bag: null};
}

/** Changes to an item. Only the fields in the request change. */
export function applyItemPatch (item, input) {
	if (!isObj(input)) throw new TreasuryError("item must be an object");
	const next = {...item};
	if (Object.hasOwn(input, "name")) next.name = parseName(input.name);
	if (Object.hasOwn(input, "qty")) next.qty = safeInt(input.qty, 1, next.contents ? 1 : TREASURY_LIMITS.itemQty, "quantity");
	if (Object.hasOwn(input, "note")) next.note = parseNote(input.note);
	if (Object.hasOwn(input, "key")) next.key = parseKey(input.key);
	// The spell belongs to the scroll, and the other fields to the item that was there. Another item has none.
	if (next.key !== item.key) {
		delete next.spell;
		delete next.variant;
		delete next.base;
		delete next.weight;
		delete next.rules;
		delete next.used;
		delete next.renamed;
		delete next.ownWeight;
	}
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

/** The entry of the inventory that a loot item joins, if there is one. The entry has the same content and stands in the same place. */
function entryToJoin (inventory, item, {state, container}) {
	const isFull = e => inventory.some(x => x.container === e.id);
	const isPlain = e => !e.custom && !e.variant && !e.bag && !isChanged(e) && !isFull(e) && !spentCharges(state, e.id);
	return inventory.find(e => e.ref === item.key
		&& (e.spell ?? null) === (item.spell ?? null)
		&& (e.container ?? null) === container
		&& (e.notes || null) === (item.note || null)
		&& isPlain(e));
}

/** What a new entry of the inventory says about its thing: an item of the data, a variant with its base item, or an own item. */
function thingOf (item) {
	if (item.key) return {ref: item.key};
	if (item.variant) return {variant: item.variant, base: item.base};
	return {
		custom: {
			name: item.name,
			description: item.note,
			...(item.weight ? {weight: item.weight} : {}),
			...(item.rules ? {rules: structuredClone(item.rules)} : {}),
		},
	};
}

/**
 * The character with `qty` of a loot item in its inventory. Input is not changed.
 * An item with a key from the item index becomes a normal entry. It joins an entry of the same item with the same note.
 * An item without a key becomes an own item with the note as its description, and with its rules.
 * A spell scroll keeps its spell, and joins only a scroll with the same spell.
 * `bag` makes a new entry that is a bag. `container` is the id of the bag that the item goes into.
 * An item joins only an entry in the same place that is no bag.
 */
export function creditItem (charData, item, qty, entryId, {bag = false, container = null} = {}) {
	const next = structuredClone(charData);
	const inv = Array.isArray(next.inventory) ? next.inventory : [];
	const place = {...(bag ? {bag: true} : {}), ...(container ? {container} : {})};
	// What the owner changed about the item comes back with it.
	const own = {...(item.renamed ? {name: item.name} : {}), ...(item.ownWeight === undefined ? {} : {weight: item.ownWeight})};
	// A note belongs to its own item, so only entries with the same note join.
	// An item with spent charges keeps its own entry, and so does one that arrives fresh beside such an item.
	if (item.key && !bag && !item.used && !isChanged(own)) {
		const same = entryToJoin(inv, item, {state: next.state, container});
		if (same) {
			const n = (same.qty ?? 1) + qty;
			if (n > TREASURY_LIMITS.itemQty) throw new TreasuryError("the character cannot carry that many");
			same.qty = n;
			next.inventory = inv;
			return next;
		}
	}
	if (inv.length >= TREASURY_LIMITS.inventory) throw new TreasuryError("the inventory of the character is full");
	// An own item has its name and its note as its description.
	const isOwnItem = !item.key && !item.variant;
	inv.push({
		id: entryId, ...thingOf(item), qty, equipped: false, attuned: false, notes: isOwnItem ? null : item.note,
		...(!isOwnItem && item.spell ? {spell: item.spell} : {}),
		...(isOwnItem ? {} : own),
		...place,
	});
	next.inventory = inv;
	if (item.used) next.state = withCharges(next.state, entryId, item.used);
	return next;
}

/**
 * The character with an entry of the treasury in its inventory: `qty` of an item, or a bag together with
 * everything in it. The bag arrives as a bag, with its contents inside.
 * `makeId` returns a new inventory id for each call. Input is not changed.
 */
export function creditEntry (charData, entry, qty, makeId) {
	if (!entry.contents) return creditItem(charData, entry, qty, makeId());
	const bagId = makeId();
	let next = creditItem(charData, entry, qty, bagId, {bag: true});
	for (const inner of entry.contents) next = creditItem(next, inner, inner.qty, makeId(), {container: bagId});
	return next;
}

/** What an entry of the treasury says about the thing of an inventory entry. `used` are the spent charges. */
function lootOf (e, used) {
	// What the owner changed about the item.
	const changed = {...(e.name ? {renamed: true} : {}), ...(e.weight === undefined ? {} : {ownWeight: e.weight})};
	if (e.ref) return {key: e.ref, spell: e.spell, used, ...changed};
	if (e.variant) return {variant: e.variant, base: e.base, spell: e.spell, used, ...changed};
	return {weight: e.custom?.weight || 0, rules: e.custom?.rules, used};
}

const cleanName = v => cleanLine(String(v ?? "")).trim().slice(0, TREASURY_LIMITS.name).trim() || "Item";

/**
 * Take an own item out of a character for the treasury: `qty` of an item, or a bag together with everything
 * in it. `nameOf(entry)` gives the name in the treasury, `makeId()` a treasury id.
 * Returns {char, entry}. Input is not changed. What the treasury cannot hold without a loss is refused.
 */
export function takeFromCharacter (charData, {entryId, qty}, {makeId, nameOf}) {
	const inventory = Array.isArray(charData.inventory) ? charData.inventory : [];
	const own = inventory.find(e => e.id === entryId);
	if (!own) throw new TreasuryError("The character does not have this item any more", {status: 409, code: "conflict"});
	if (typeof qty !== "number" || !Number.isSafeInteger(qty) || qty < 1) throw new TreasuryError("quantity must be a whole number of at least 1");
	const have = own.qty ?? 1;
	if (qty > have) throw new TreasuryError(`The character only has ${have}`, {status: 409, code: "conflict"});
	// An empty stack inside a bag is nothing to give. It stays with the character.
	const inside = inventory.filter(e => e.container === own.id && (e.qty ?? 1) > 0);
	if (inside.length && have !== 1) throw new TreasuryError("A bag with contents goes as one bag. Set it to a quantity of 1 first.");
	if (inside.length > TREASURY_LIMITS.bagContents) throw new TreasuryError(`a bag in the treasury holds at most ${TREASURY_LIMITS.bagContents} items`);

	const raw = e => {
		const name = cleanName(nameOf(e));
		// The description of an own item, or the note at another item. The party reads it in the treasury.
		const text = e.custom ? e.custom.description : e.notes;
		const note = text ? String(text).replace(/\r\n?/g, "\n").replace(/\t/g, " ") : null;
		if (note && note.length > TREASURY_LIMITS.note) {
			throw new TreasuryError(`The description of "${name}" is too long for the treasury (at most ${TREASURY_LIMITS.note} characters)`);
		}
		// The spent charges go along when the whole stack goes. They stay with the character otherwise.
		const used = e !== own || qty === have ? spentCharges(charData.state, e.id) : 0;
		return {name, qty: e.qty ?? 1, note, ...lootOf(e, used)};
	};
	const isBag = inside.length > 0 || (own.bag === true && have === 1);
	const entry = parseEntry({...raw(own), qty, ...(isBag ? {contents: inside.map(raw)} : {})}, makeId);

	const gone = new Set([own.id, ...inside.map(e => e.id)]);
	const left = qty < have
		? inventory.map(e => (e.id === own.id ? {...e, qty: have - qty} : e))
		: inventory.filter(e => !gone.has(e.id));
	const char = {...charData, inventory: repairContainers(left)};
	if (qty === have && charData.state) char.state = withoutCharges(charData.state, gone);
	return {char, entry};
}
