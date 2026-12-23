// Party treasury: shared coins and loot, edited by the DM, claimed by the players.
// The treasury lives in the party document (party.treasury). A claim also changes a character document.
//
// Concurrency: Node runs one handler step at a time. Every handler reads the request body first.
// After that it checks and changes the data without any `await` in between, and only then it saves.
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

/**
 * Register the treasury routes.
 * `helpers` are the party helpers of api.js: requireUser, getParty, limit, publishCharacter and setData.
 */
export function registerTreasury (router, {store, live}, {requireUser, getParty, limit, publishCharacter, setData}) {
	const body = async (ctx, bytes = 4096) => {
		const b = await readJson(ctx.req, bytes);
		if (!isObj(b)) throw new HttpError(400, "invalid", "Expected an object");
		return b;
	};

	// Treasury errors become HTTP errors. Validation errors from the character module map to 400 in api.js.
	const guard = fn => async ctx => {
		try {
			await fn(ctx);
		} catch (e) {
			if (e instanceof TreasuryError) throw new HttpError(e.status, e.code, e.message);
			throw e;
		}
	};

	const publish = party => live.publish(party.id, "treasury", treasuryView(ensureTreasury(party)));

	/** Record a change: version, history, save, live update. Call it without an `await` before it. */
	const commit = async (party, ctx, entry, characters = []) => {
		const tr = ensureTreasury(party);
		tr.version++;
		pushHistory(tr, {id: newId(), at: new Date().toISOString(), by: ctx.user.username, ...entry});
		const now = new Date().toISOString();
		for (const doc of characters) {
			doc.version++;
			doc.updatedAt = now;
		}
		await Promise.all([store.parties.put(party), ...characters.map(doc => store.characters.put(doc))]);
		for (const doc of characters) publishCharacter(doc);
		publish(party);
	};

	const write = (path, {dm, bytes}, handler) => router.add("POST", path, guard(async ctx => {
		const user = requireUser(ctx);
		limit(`treasury:${user.id}`, RATE, 60e3);
		getParty(ctx, ctx.params.id, {dm}); // reject early: outsiders and players learn nothing from the body
		const b = await body(ctx, bytes);
		// The party may have changed while the body arrived (deleted, member removed): look it up again.
		const {party} = getParty(ctx, ctx.params.id, {dm});
		await handler(ctx, party, b);
	}));

	/** A character of the signed-in user that is a member of this party. */
	const ownCharacter = (ctx, party, characterId) => {
		const member = typeof characterId === "string" ? party.members.find(m => m.characterId === characterId && m.userId === ctx.user.id) : null;
		const doc = member ? store.characters.get(member.characterId) : null;
		if (!doc || doc.partyId !== party.id) throw new HttpError(403, "forbidden", "Not your character");
		return doc;
	};

	router.add("GET", "/api/parties/:id/treasury", async ctx => {
		const {party} = getParty(ctx, ctx.params.id);
		sendJson(ctx.res, 200, {treasury: treasuryView(ensureTreasury(party))});
	});

	// --- DM: change coins by a signed amount per coin type
	write("/api/parties/:id/treasury/coins", {dm: true}, async (ctx, party, b) => {
		const tr = ensureTreasury(party);
		const delta = parseCoins(b.delta, {signed: true});
		tr.coins = addCoins(tr.coins, delta, {status: 409, code: "conflict"});
		await commit(party, ctx, {kind: "coins", coins: delta});
		sendJson(ctx.res, 200, {treasury: treasuryView(tr)});
	});

	// --- DM: add a loot item
	write("/api/parties/:id/treasury/items", {dm: true}, async (ctx, party, b) => {
		const tr = ensureTreasury(party);
		if (tr.items.length >= TREASURY_LIMITS.items) throw new TreasuryError(`the treasury holds at most ${TREASURY_LIMITS.items} items`);
		const item = parseNewItem(b, newId());
		if (countEntries(tr.items) >= TREASURY_LIMITS.entries) throw new TreasuryError(`the treasury holds at most ${TREASURY_LIMITS.entries} items with the contents of bags`);
		tr.items.push(item);
		await commit(party, ctx, {kind: "item.add", item: {name: item.name, qty: item.qty}});
		sendJson(ctx.res, 201, {treasury: treasuryView(tr), item});
	});

	// --- DM: change a loot item
	router.add("PATCH", "/api/parties/:id/treasury/items/:itemId", guard(async ctx => {
		const user = requireUser(ctx);
		limit(`treasury:${user.id}`, RATE, 60e3);
		getParty(ctx, ctx.params.id, {dm: true});
		const b = await body(ctx);
		const {party} = getParty(ctx, ctx.params.id, {dm: true});
		const tr = ensureTreasury(party);
		const at = isId(ctx.params.itemId) ? tr.items.findIndex(i => i.id === ctx.params.itemId) : -1;
		if (at < 0) throw new HttpError(404, "not_found", "Item not found");
		const next = applyItemPatch(tr.items[at], b);
		tr.items[at] = next;
		await commit(party, ctx, {kind: "item.edit", item: {name: next.name, qty: next.qty}});
		sendJson(ctx.res, 200, {treasury: treasuryView(tr), item: next});
	}));

	// --- DM: remove a loot item
	router.add("DELETE", "/api/parties/:id/treasury/items/:itemId", guard(async ctx => {
		const user = requireUser(ctx);
		limit(`treasury:${user.id}`, RATE, 60e3);
		const {party} = getParty(ctx, ctx.params.id, {dm: true});
		const tr = ensureTreasury(party);
		const at = isId(ctx.params.itemId) ? tr.items.findIndex(i => i.id === ctx.params.itemId) : -1;
		if (at < 0) throw new HttpError(404, "not_found", "Item not found");
		const [gone] = tr.items.splice(at, 1);
		await commit(party, ctx, {kind: "item.remove", item: {name: gone.name, qty: gone.qty}});
		sendJson(ctx.res, 200, {treasury: treasuryView(tr)});
	}));

	// --- DM: remove an item from a bag
	router.add("DELETE", "/api/parties/:id/treasury/items/:itemId/contents/:contentId", guard(async ctx => {
		const user = requireUser(ctx);
		limit(`treasury:${user.id}`, RATE, 60e3);
		const {party} = getParty(ctx, ctx.params.id, {dm: true});
		const tr = ensureTreasury(party);
		const bag = isId(ctx.params.itemId) ? tr.items.find(i => i.id === ctx.params.itemId) : null;
		const gone = isId(ctx.params.contentId) ? bag?.contents?.find(c => c.id === ctx.params.contentId) : null;
		if (!gone) throw new HttpError(404, "not_found", "Item not found");
		tr.items = takeEntry(tr.items, {itemId: gone.id, bagId: bag.id, qty: gone.qty}).items;
		await commit(party, ctx, {kind: "item.remove", item: {name: gone.name, qty: gone.qty}});
		sendJson(ctx.res, 200, {treasury: treasuryView(tr)});
	}));

	// --- Player: put an item of an own character into the treasury, for the others to claim
	write("/api/parties/:id/treasury/give", {dm: false, bytes: 16384}, async (ctx, party, b) => {
		const tr = ensureTreasury(party);
		const doc = ownCharacter(ctx, party, b.characterId);
		// The player chose from a list. A change of the character since then can make that choice wrong.
		if (b.version !== doc.version) throw new HttpError(409, "conflict", "The character has changed in the meantime. Try again.");
		const names = isObj(b.names) ? b.names : {};
		const out = takeFromCharacter(doc.data, {entryId: b.entryId, qty: b.qty}, {makeId: newId, nameOf: e => givenName(e, names)});
		if (tr.items.length >= TREASURY_LIMITS.items || countEntries([...tr.items, out.entry]) > TREASURY_LIMITS.entries) throw new TreasuryError("the treasury is full");
		// validateCharacter checks the limits of the whole document once more. It throws before anything changed.
		const checked = validateCharacter(out.char);
		tr.items.push(out.entry);
		setData(doc, checked);
		await commit(party, ctx, {kind: "give.item", characterId: doc.id, characterName: doc.data.name, item: {name: out.entry.name, qty: out.entry.qty}}, [doc]);
		sendJson(ctx.res, 200, {treasury: treasuryView(tr), character: {id: doc.id, version: doc.version}});
	});

	// --- Player: claim an item or coins for one of the own characters
	write("/api/parties/:id/treasury/claim", {dm: false}, async (ctx, party, b) => {
		const tr = ensureTreasury(party);
		const wantsItem = b.itemId != null;
		const wantsCoins = b.coins != null;
		if (wantsItem === wantsCoins) throw new TreasuryError("claim either an item or coins");
		const doc = ownCharacter(ctx, party, b.characterId);
		const who = {characterId: doc.id, characterName: doc.data.name};

		// Work out the whole result first. The data changes only after every check has passed.
		let nextData;
		let entry;
		let apply;
		if (wantsItem) {
			// With "bagId" the item comes out of that bag. A claimed bag brings its contents along.
			const result = takeEntry(tr.items, {itemId: b.itemId, bagId: b.bagId ?? null, qty: b.qty});
			nextData = creditEntry(doc.data, result.taken, result.taken.qty, () => newId().slice(0, 24));
			entry = {kind: "claim.item", ...who, item: {name: result.taken.name, qty: result.taken.qty}};
			apply = () => {
				tr.items = result.items;
			};
		} else {
			const amount = parseCoins(b.coins);
			const left = addCoins(tr.coins, negateCoins(amount), {status: 409, code: "conflict"});
			nextData = creditCoins(doc.data, amount);
			entry = {kind: "claim.coins", ...who, coins: amount};
			apply = () => {
				tr.coins = left;
			};
		}
		// validateCharacter checks the limits of the whole document once more. It throws before anything changed.
		const checked = validateCharacter(nextData);
		apply();
		setData(doc, checked);
		await commit(party, ctx, entry, [doc]);
		sendJson(ctx.res, 200, {treasury: treasuryView(tr), character: {id: doc.id, version: doc.version, currency: doc.data.currency}});
	});

	// --- DM: split the coins evenly among the member characters. The rest stays in the treasury.
	write("/api/parties/:id/treasury/split", {dm: true}, async (ctx, party) => {
		const tr = ensureTreasury(party);
		const docs = party.members.map(m => store.characters.get(m.characterId)).filter(c => c && c.partyId === party.id);
		if (!docs.length) throw new TreasuryError("The party has no characters");
		const {share, rest} = splitCoins(tr.coins, docs.length);
		if (!hasCoins(share)) throw new TreasuryError("There are not enough coins to give each character one");
		// Build and check every new document first: all characters get their share, or none does.
		const nextDatas = docs.map(d => validateCharacter(creditCoins(d.data, share)));
		docs.forEach((d, i) => {
			setData(d, nextDatas[i]);
		});
		tr.coins = rest;
		await commit(party, ctx, {kind: "split", coins: share, count: docs.length}, docs);
		sendJson(ctx.res, 200, {treasury: treasuryView(tr), share});
	});

}
