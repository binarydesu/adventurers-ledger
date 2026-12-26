// The NPCs of a DM. An NPC belongs to a user and not to a party, so each party of this DM has it. Nobody else can read
// one, also not an admin: every route looks only at the NPCs of the user who asks, and no live event has one. In the
// editions without a server, a player at the table cannot call these routes (table-host.js). The version of an NPC stops
// a second tab with an old state.

import {HttpError, readJson, sendJson} from "./http.js";
import {newId} from "./store.js";
import {NPC_LIMITS, npcStat, parseNpc} from "../shared/npc.js";
import {keepNpc} from "../shared/encounter-plan.js";

/** A short row for the lists. The texts come with the single NPC. */
function row ({id, version, updatedAt, data}) {
	const stat = npcStat({...data, trait: [], action: [], bonus: [], reaction: [], legendary: []});
	return {id, version, updatedAt, ruleset: data.ruleset, name: stat.name, ...(data.playersName ? {playersName: data.playersName} : {}), size: stat.size, type: stat.type, cr: stat.cr, ac: stat.ac, hp: stat.hp, ...(data.token ? {token: data.token} : {}), init: stat.initiative, legendary: data.legendary.length > 0, ...(stat.sidekick ? {sidekick: {...stat.sidekick, key: data.sidekick.class.key, parties: data.sidekick.parties.map(p => p.id)}} : {})};
}

/** One NPC with all of its fields. An NPC from before a field was there gets it here (`parseNpc`). */
const whole = ({id, version, data}) => ({id, version, data: parseNpc(data)});

export function registerNpcs (router, {store}, {requireUser, limit}) {
	const ofUser = user => store.npcs.all().filter(x => x.ownerId === user.id);
	const find = ({user, params}) => {
		const doc = store.npcs.get(params.npcId);
		if (doc?.ownerId !== user.id) throw new HttpError(404, "not_found", "NPC not found");
		return doc;
	};
	const partiesOf = user => store.parties.all().filter(p => p.dmId === user.id && p.encounters?.length);
	const send = (ctx, status, doc) => sendJson(ctx.res, status, {
		npcs: ofUser(ctx.user).map(row).sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1)),
		...(doc ? {npc: whole(doc)} : {}),
	});
	const route = (method, path, handler) => router.add(method, path, async ctx => {
		limit(`npcs:${requireUser(ctx).id}`, 240, 60e3);
		return handler(ctx);
	});

	route("GET", "/api/npcs", ctx => send(ctx, 200));

	route("GET", "/api/npcs/:npcId", ctx => {
		sendJson(ctx.res, 200, {npc: whole(find(ctx))});
	});

	// The encounters that have this NPC, for the question before the DM deletes it.
	route("GET", "/api/npcs/:npcId/encounters", ctx => {
		const {id} = find(ctx);
		sendJson(ctx.res, 200, {encounters: partiesOf(ctx.user).flatMap(p => p.encounters.filter(x => x.monsters.some(m => m.npcId === id)).map(x => ({name: x.name, party: p.name})))});
	});

	route("POST", "/api/npcs", async ctx => {
		const body = await readJson(ctx.req, NPC_LIMITS.bodyBytes);
		if (ofUser(ctx.user).length >= NPC_LIMITS.npcs) throw new HttpError(400, "too_many", `You can have at most ${NPC_LIMITS.npcs} NPCs. Delete one that you do not need any more.`);
		const now = new Date().toISOString();
		const doc = {id: newId(), ownerId: ctx.user.id, version: 1, createdAt: now, updatedAt: now, data: parseNpc(body?.data)};
		await store.npcs.put(doc);
		send(ctx, 201, doc);
	});

	route("PUT", "/api/npcs/:npcId", async ctx => {
		find(ctx); // reject early
		const body = await readJson(ctx.req, NPC_LIMITS.bodyBytes);
		// The NPC may have changed while the body arrived: look it up again.
		const old = find(ctx);
		if (body?.version !== old.version) throw new HttpError(409, "conflict", "This NPC has changed in the meantime");
		const doc = {...old, version: old.version + 1, updatedAt: new Date().toISOString(), data: parseNpc(body.data)};
		await store.npcs.put(doc);
		send(ctx, 200, doc);
	});

	route("DELETE", "/api/npcs/:npcId", async ctx => {
		const {id, data} = find(ctx);
		// The encounters keep the last name and the last rating.
		for (const party of partiesOf(ctx.user)) {
			const next = keepNpc(party.encounters, id, data);
			if (!next) continue;
			party.encounters = next;
			await store.parties.put(party);
		}
		await store.npcs.delete(id);
		send(ctx, 200);
	});
}
