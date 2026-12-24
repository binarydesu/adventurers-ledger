// Loot drops: prepared loot of the game master (party.loot) and its release into the party treasury.
// Players must not learn of a prepared drop: every route here is for the game master only, and no other
// answer and no live event carries party.loot.
//
// Concurrency: as in treasury.js, a handler reads the body first and then checks and changes the data
// without any `await` in between. The version of a drop stops a second tab with an old list: it cannot
// bring back loot that was dropped already.

import {HttpError, readJson, sendJson} from "./http.js";
import {newId, isId} from "./store.js";
import {TreasuryError, ensureTreasury, treasuryView, pushHistory, hasCoins} from "../shared/treasury.js";
import {LOOT_LIMITS, parseDrop, releaseFromDrop, describeEntries, countDropEntries} from "../shared/loot.js";

// A drop with bags and notes is larger than the other requests.
const BODY_BYTES = 512 * 1024;
// Requests per user and minute, shared with the treasury routes.
const RATE = 240;

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

/** Register the loot routes. `helpers` are the party helpers of api.js: requireUser, getParty and limit. */
export function registerLoot (router, {store, live}, {requireUser, getParty, limit}) {
	const dropsOf = party => party.loot || [];

	const route = (method, path, handler) => router.add(method, path, async ctx => {
		try {
			const user = requireUser(ctx);
			limit(`treasury:${user.id}`, RATE, 60e3);
			getParty(ctx, ctx.params.id, {dm: true}); // reject early: players learn nothing from the body
			let body = {};
			if (method === "POST" || method === "PUT") {
				body = await readJson(ctx.req, BODY_BYTES);
				if (!isObj(body)) throw new HttpError(400, "invalid", "Expected an object");
			}
			// The party may have changed while the body arrived: look it up again.
			const {party} = getParty(ctx, ctx.params.id, {dm: true});
			await handler(ctx, party, body);
		} catch (e) {
			if (e instanceof TreasuryError) throw new HttpError(e.status, e.code, e.message);
			throw e;
		}
	});

	/** The drop of the address. With `version`, the caller must have seen its latest state. */
	const find = (party, ctx, version) => {
		const at = isId(ctx.params.dropId) ? dropsOf(party).findIndex(d => d.id === ctx.params.dropId) : -1;
		if (at < 0) throw new HttpError(404, "not_found", "Loot drop not found");
		const drop = party.loot[at];
		if (version !== undefined && version !== drop.version) throw new HttpError(409, "conflict", "This loot drop has changed in the meantime");
		return {at, drop};
	};

	const checkTotal = drops => {
		if (countDropEntries(drops) > LOOT_LIMITS.total) throw new TreasuryError(`all loot drops together hold at most ${LOOT_LIMITS.total} items`);
	};

	route("GET", "/api/parties/:id/loot", async (ctx, party) => {
		sendJson(ctx.res, 200, {drops: dropsOf(party)});
	});

	route("POST", "/api/parties/:id/loot", async (ctx, party, body) => {
		if (dropsOf(party).length >= LOOT_LIMITS.drops) throw new TreasuryError(`a party has at most ${LOOT_LIMITS.drops} loot drops`);
		const drop = parseDrop(body, {id: newId(), version: 1, newId, isId});
		const next = [...dropsOf(party), drop];
		checkTotal(next);
		party.loot = next;
		await store.parties.put(party);
		sendJson(ctx.res, 201, {drops: party.loot});
	});

	route("PUT", "/api/parties/:id/loot/:dropId", async (ctx, party, body) => {
		const {at, drop} = find(party, ctx, Number(body.version));
		const changed = parseDrop(body, {id: drop.id, version: drop.version + 1, newId, isId});
		const next = party.loot.map((d, i) => (i === at ? changed : d));
		checkTotal(next);
		party.loot = next;
		await store.parties.put(party);
		sendJson(ctx.res, 200, {drops: party.loot});
	});

	route("DELETE", "/api/parties/:id/loot/:dropId", async (ctx, party) => {
		const {at} = find(party, ctx);
		party.loot = party.loot.filter((_, i) => i !== at);
		await store.parties.put(party);
		sendJson(ctx.res, 200, {drops: party.loot});
	});

	// --- Move one entry, the coins, or the whole drop into the treasury
	route("POST", "/api/parties/:id/loot/:dropId/release", async (ctx, party, body) => {
		const {at, drop} = find(party, ctx, Number(body.version));
		// Without an entry, the whole drop goes.
		const entryId = body.entryId ?? null;
		if (entryId !== null && typeof entryId !== "string") throw new HttpError(400, "invalid", "entryId is invalid");
		const treasury = ensureTreasury(party);
		// Work out the whole result first. The data changes only after every check has passed.
		const out = releaseFromDrop(treasury, drop, {entryId, coins: body.coins === true});
		treasury.coins = out.coins;
		treasury.items = out.items;
		party.loot = out.drop
			? party.loot.map((d, i) => (i === at ? {...out.drop, version: drop.version + 1} : d))
			: party.loot.filter((_, i) => i !== at);
		treasury.version++;
		// The history tells the party what appeared. It leaves out the name that the game master gave the drop.
		const entry = {id: newId(), at: new Date().toISOString(), by: ctx.user.username, kind: "loot"};
		if (out.released.entries.length) entry.what = describeEntries(out.released.entries);
		if (hasCoins(out.released.coins)) entry.coins = out.released.coins;
		pushHistory(treasury, entry);
		await store.parties.put(party);
		live.publish(party.id, "treasury", treasuryView(treasury));
		sendJson(ctx.res, 200, {drops: party.loot, treasury: treasuryView(treasury)});
	});
}
