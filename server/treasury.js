// Party treasury: shared coins and loot, edited by the DM, claimed by the players.
// The treasury lives in the party document (party.treasury). A claim also changes a character document.
//
// Concurrency: Node runs one handler step at a time. Every handler reads the request body first.
// After that it checks and changes the data without any `await` in between, and only then it saves (see `changeRoutes`).
// So two claims for the last item cannot both pass the check: the second one sees the new state.

import {HttpError, readJson, sendJson} from "./http.js";
import {newId, isId} from "./store.js";
import {validateCharacter} from "../shared/character.js";
import {
	TREASURY_LIMITS, TreasuryError, ensureTreasury, treasuryView, parseCoins, parseNewItem, applyItemPatch, addCoins, negateCoins,
	pushHistory, splitCoins, hasCoins, creditCoins, creditEntry, takeEntry, countEntries, takeFromCharacter,
} from "../shared/treasury.js";

// Requests per user and minute, for all treasury routes together.
const RATE = 240;

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

/** The name of a given item. A name from the client counts only when it names the same item. */
function givenName (entry, names) {
	if (entry.custom) return entry.custom.name;
	// An item with a name of its own keeps it.
	if (entry.name) return entry.name;
	const part = String(entry.ref || entry.base || "").split("|")[0];
	const sent = typeof names[entry.id] === "string" ? names[entry.id].trim() : "";
	if (sent && (entry.ref ? sent.toLowerCase() === part : sent.toLowerCase().includes(part))) return sent;
	return part.replace(/(^|[\s(-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
}

const publicItem = ({name, qty}) => ({name, qty});

const itemNotFound = () => new HttpError(404, "not_found", "Item not found");

/** The place of an item in the list of the treasury. */
function indexOfItem (treasury, id) {
	const at = isId(id) ? treasury.items.findIndex(i => i.id === id) : -1;
	if (at < 0) throw itemNotFound();
	return at;
}

/**
 * Register the treasury routes.
 * `helpers` are the party helpers of api.js: requireUser, getParty, limit, publishCharacter and setData.
 */
export function registerTreasury (router, {store, live}, helpers) {
	const {getParty} = helpers;
	router.add("GET", "/api/parties/:id/treasury", async ctx => {
		const {party} = getParty(ctx, ctx.params.id);
		sendJson(ctx.res, 200, {treasury: treasuryView(ensureTreasury(party))});
	});
	const change = changeRoutes(router, {store, live}, helpers);
	registerLoot(change);
	registerSplit(change, store, helpers);
	registerPlayers(change, store, helpers);
}

/**
 * Returns `change(method, path, {dm, bytes}, handler)`, which adds a route that changes the treasury.
 *
 * `handler({ctx, party, treasury, body})` is not async: it checks everything, changes the documents, and returns
 * {entry, characters, answer, status}. `entry` is the line in the history. `characters` are the documents that changed
 * too. `answer()` gives the fields of the answer besides the treasury, after the save.
 */
function changeRoutes (router, {store, live}, {requireUser, getParty, limit, publishCharacter}) {
	/** Record a change: version, history, save, live update. Call it without an `await` before it. */
	const commit = async (party, username, entry, characters) => {
		const treasury = ensureTreasury(party);
		treasury.version++;
		const now = new Date().toISOString();
		pushHistory(treasury, {id: newId(), at: now, by: username, ...entry});
		for (const doc of characters) {
			doc.version++;
			doc.updatedAt = now;
		}
		await Promise.all([store.parties.put(party), ...characters.map(doc => store.characters.put(doc))]);
		for (const doc of characters) publishCharacter(doc);
		live.publish(party.id, "treasury", treasuryView(ensureTreasury(party)));
	};

	const run = async (ctx, {hasBody, dm, bytes}, handler) => {
		const user = requireUser(ctx);
		limit(`treasury:${user.id}`, RATE, 60e3);
		let {party} = getParty(ctx, ctx.params.id, {dm}); // reject early: outsiders and players learn nothing from the body
		let body = null;
		if (hasBody) {
			body = await readJson(ctx.req, bytes);
			// The party may have changed while the body arrived (deleted, member removed): look it up again.
			({party} = getParty(ctx, ctx.params.id, {dm}));
		}
		const treasury = ensureTreasury(party);
		const {entry, characters = [], answer = () => ({}), status = 200} = handler({ctx, party, treasury, body});
		await commit(party, ctx.user.username, entry, characters);
		sendJson(ctx.res, status, {treasury: treasuryView(treasury), ...answer()});
	};

	return (method, path, {dm, bytes = 4096}, handler) => router.add(method, path, async ctx => {
		try {
			await run(ctx, {hasBody: method !== "DELETE", dm, bytes}, handler);
		} catch (e) {
			// Treasury errors become HTTP errors. Validation errors from the character module map to 400 in api.js.
			if (e instanceof TreasuryError) throw new HttpError(e.status, e.code, e.message);
			throw e;
		}
	});
}

/** The DM changes the coins and the loot. */
function registerLoot (change) {
	// A signed amount for each coin type.
	change("POST", "/api/parties/:id/treasury/coins", {dm: true}, ({treasury, body}) => {
		const delta = parseCoins(body.delta, {signed: true});
		treasury.coins = addCoins(treasury.coins, delta, {status: 409, code: "conflict"});
		return {entry: {kind: "coins", coins: delta}};
	});

	change("POST", "/api/parties/:id/treasury/items", {dm: true}, ({treasury, body}) => {
		const {items, entries} = TREASURY_LIMITS;
		if (treasury.items.length >= items) throw new TreasuryError(`the treasury holds at most ${items} items`);
		const item = parseNewItem(body, newId());
		if (countEntries(treasury.items) >= entries) throw new TreasuryError(`the treasury holds at most ${entries} items with the contents of bags`);
		treasury.items.push(item);
		return {entry: {kind: "item.add", item: publicItem(item)}, answer: () => ({item}), status: 201};
	});

	change("PATCH", "/api/parties/:id/treasury/items/:itemId", {dm: true}, ({ctx, treasury, body}) => {
		const at = indexOfItem(treasury, ctx.params.itemId);
		const item = applyItemPatch(treasury.items[at], body);
		treasury.items[at] = item;
		return {entry: {kind: "item.edit", item: publicItem(item)}, answer: () => ({item})};
	});

	change("DELETE", "/api/parties/:id/treasury/items/:itemId", {dm: true}, ({ctx, treasury}) => {
		const [gone] = treasury.items.splice(indexOfItem(treasury, ctx.params.itemId), 1);
		return {entry: {kind: "item.remove", item: publicItem(gone)}};
	});

	// An item in a bag.
	change("DELETE", "/api/parties/:id/treasury/items/:itemId/contents/:contentId", {dm: true}, ({ctx, treasury}) => {
		const {itemId, contentId} = ctx.params;
		const bag = treasury.items[indexOfItem(treasury, itemId)];
		const gone = isId(contentId) ? bag.contents?.find(c => c.id === contentId) : null;
		if (!gone) throw itemNotFound();
		treasury.items = takeEntry(treasury.items, {itemId: gone.id, bagId: bag.id, qty: gone.qty}).items;
		return {entry: {kind: "item.remove", item: publicItem(gone)}};
	});
}

/** The DM splits the coins evenly among the member characters. The rest stays in the treasury. */
function registerSplit (change, store, {setData}) {
	change("POST", "/api/parties/:id/treasury/split", {dm: true}, ({party, treasury}) => {
		const docs = party.members.map(m => store.characters.get(m.characterId)).filter(c => c && c.partyId === party.id);
		if (!docs.length) throw new TreasuryError("The party has no characters");
		const {share, rest} = splitCoins(treasury.coins, docs.length);
		if (!hasCoins(share)) throw new TreasuryError("There are not enough coins to give each character one");
		// Build and check every new document first: all characters get their share, or none does.
		const checked = docs.map(doc => validateCharacter(creditCoins(doc.data, share)));
		docs.forEach((doc, i) => setData(doc, checked[i]));
		treasury.coins = rest;
		return {entry: {kind: "split", coins: share, count: docs.length}, characters: docs, answer: () => ({share})};
	});
}

// The result of a claim: the new data of the character, what stays in the treasury, and what the history says.

/** With `bagId` the item comes out of that bag. A claimed bag brings its contents along. */
function claimItem (treasury, data, {itemId, bagId, qty}) {
	const {items, taken} = takeEntry(treasury.items, {itemId, bagId: bagId ?? null, qty});
	return {
		data: creditEntry(data, taken, taken.qty, () => newId().slice(0, 24)),
		left: {items},
		kind: "claim.item",
		claimed: {item: publicItem(taken)},
	};
}

function claimCoins (treasury, data, {coins}) {
	const amount = parseCoins(coins);
	const left = addCoins(treasury.coins, negateCoins(amount), {status: 409, code: "conflict"});
	return {data: creditCoins(data, amount), left: {coins: left}, kind: "claim.coins", claimed: {coins: amount}};
}

/** The players put items of their characters into the treasury, and take items and coins out of it. */
function registerPlayers (change, store, {setData}) {
	/** A character of the signed-in user that is a member of this party. */
	const ownCharacter = (ctx, party, id) => {
		const isOwn = typeof id === "string" && party.members.some(m => m.characterId === id && m.userId === ctx.user.id);
		const doc = isOwn ? store.characters.get(id) : null;
		if (!doc || doc.partyId !== party.id) throw new HttpError(403, "forbidden", "Not your character");
		return doc;
	};

	change("POST", "/api/parties/:id/treasury/give", {dm: false, bytes: 16384}, ({ctx, party, treasury, body}) => {
		const doc = ownCharacter(ctx, party, body.characterId);
		// The player chose from a list. A change of the character since then can make that choice wrong.
		if (body.version !== doc.version) throw new HttpError(409, "conflict", "The character has changed in the meantime. Try again.");
		const names = isObj(body.names) ? body.names : {};
		const {char, entry: given} = takeFromCharacter(doc.data, body, {makeId: newId, nameOf: e => givenName(e, names)});
		const isFull = treasury.items.length >= TREASURY_LIMITS.items || countEntries([...treasury.items, given]) > TREASURY_LIMITS.entries;
		if (isFull) throw new TreasuryError("the treasury is full");
		// validateCharacter checks the limits of the whole document once more. It throws before anything changed.
		const checked = validateCharacter(char);
		treasury.items.push(given);
		setData(doc, checked);
		return {
			entry: {kind: "give.item", characterId: doc.id, characterName: doc.data.name, item: publicItem(given)},
			characters: [doc],
			answer: () => ({character: {id: doc.id, version: doc.version}}),
		};
	});

	change("POST", "/api/parties/:id/treasury/claim", {dm: false}, ({ctx, party, treasury, body}) => {
		const wantsItem = body.itemId != null;
		if (wantsItem === (body.coins != null)) throw new TreasuryError("claim either an item or coins");
		const doc = ownCharacter(ctx, party, body.characterId);
		// Work out the whole result first. The data changes only after every check has passed.
		const {data, left, kind, claimed} = (wantsItem ? claimItem : claimCoins)(treasury, doc.data, body);
		// validateCharacter checks the limits of the whole document once more. It throws before anything changed.
		const checked = validateCharacter(data);
		Object.assign(treasury, left);
		setData(doc, checked);
		return {
			entry: {kind, characterId: doc.id, characterName: doc.data.name, ...claimed},
			characters: [doc],
			answer: () => ({character: {id: doc.id, version: doc.version, currency: doc.data.currency}}),
		};
	});
}
