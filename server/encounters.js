// Prepared encounters of the game master (party.encounters). As with the loot drops, every route is for the game
// master only, and no other answer and no live event carries party.encounters. The version of an encounter stops a
// second tab with an old list.

import {HttpError, readJson, sendJson} from "./http.js";
import {newId, isId} from "./store.js";
import {TreasuryError} from "../shared/treasury.js";
import {ENCOUNTER_LIMITS, parseEncounter} from "../shared/encounter-plan.js";

const BODY_BYTES = 64 * 1024;

/** Register the routes. `helpers` are the party helpers of api.js: requireUser, getParty and limit. */
export function registerEncounters (router, {store}, {requireUser, getParty, limit}) {
	const route = (method, path, handler) => router.add(method, path, async ctx => {
		try {
			const user = requireUser(ctx);
			limit(`encounters:${user.id}`, 240, 60e3);
			getParty(ctx, ctx.params.id, {dm: true}); // reject early: players learn nothing from the body
			const body = method === "POST" || method === "PUT" ? await readJson(ctx.req, BODY_BYTES) : null;
			// The party may have changed while the body arrived: look it up again.
			const {party} = getParty(ctx, ctx.params.id, {dm: true});
			const list = party.encounters || [];
			const next = await handler({ctx, list, body});
			if (next) {
				party.encounters = next;
				await store.parties.put(party);
			}
			sendJson(ctx.res, method === "POST" ? 201 : 200, {encounters: next || list});
		} catch (e) {
			if (e instanceof TreasuryError) throw new HttpError(e.status, e.code, e.message);
			throw e;
		}
	});
	const find = (list, ctx) => {
		const found = isId(ctx.params.encounterId) ? list.find(x => x.id === ctx.params.encounterId) : null;
		if (!found) throw new HttpError(404, "not_found", "Encounter not found");
		return found;
	};

	route("GET", "/api/parties/:id/encounters", () => null);

	route("POST", "/api/parties/:id/encounters", ({list, body}) => {
		if (list.length >= ENCOUNTER_LIMITS.encounters) throw new TreasuryError(`a party has at most ${ENCOUNTER_LIMITS.encounters} encounters`);
		return [...list, parseEncounter(body, {id: newId(), version: 1, isId})];
	});

	route("PUT", "/api/parties/:id/encounters/:encounterId", ({ctx, list, body}) => {
		const old = find(list, ctx);
		if (Number(body?.version) !== old.version) throw new HttpError(409, "conflict", "This encounter has changed in the meantime");
		const changed = parseEncounter(body, {id: old.id, version: old.version + 1, isId});
		return list.map(x => (x === old ? changed : x));
	});

	route("DELETE", "/api/parties/:id/encounters/:encounterId", ({ctx, list}) => {
		const old = find(list, ctx);
		return list.filter(x => x !== old);
	});
}
