// The roll tables that a DM makes. A table belongs to a user and not to a party, so each party of this DM has it. Nobody
// else can read one, also not an admin: every route looks only at the tables of the user who asks, and no live event has
// one. In the editions without a server, a player at the table cannot call these routes (table-host.js). A roll on a table
// is a normal secret roll of the party (POST /api/parties/:id/rolls). The version stops a second tab with an old state.

import {HttpError, readJson, sendJson} from "./http.js";
import {newId} from "./store.js";
import {DM_TABLE_LIMITS, parseDmTable} from "../shared/dm-tables.js";

export function registerRollTables (router, {store}, {requireUser, limit}) {
	const ofUser = user => store.rollTables.all().filter(x => x.ownerId === user.id);
	const find = ({user, params}) => {
		const doc = store.rollTables.get(params.tableId);
		if (doc?.ownerId !== user.id) throw new HttpError(404, "not_found", "Roll table not found");
		return doc;
	};
	const send = (ctx, status) => sendJson(ctx.res, status, {
		rollTables: ofUser(ctx.user)
			.map(({id, version, data}) => ({id, version, ...data}))
			.sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1)),
	});
	const route = (method, path, handler) => router.add(method, path, async ctx => {
		limit(`rollTables:${requireUser(ctx).id}`, 240, 60e3);
		return handler(ctx);
	});

	route("GET", "/api/roll-tables", ctx => send(ctx, 200));

	route("POST", "/api/roll-tables", async ctx => {
		const data = parseDmTable(await readJson(ctx.req, DM_TABLE_LIMITS.bodyBytes));
		if (ofUser(ctx.user).length >= DM_TABLE_LIMITS.tables) {
			const {tables} = DM_TABLE_LIMITS;
			throw new HttpError(400, "too_many", `You can have at most ${tables} roll tables. Delete one that you do not need any more.`);
		}
		const now = new Date().toISOString();
		await store.rollTables.put({id: newId(), ownerId: ctx.user.id, version: 1, createdAt: now, updatedAt: now, data});
		send(ctx, 201);
	});

	route("PUT", "/api/roll-tables/:tableId", async ctx => {
		find(ctx); // reject early
		const body = await readJson(ctx.req, DM_TABLE_LIMITS.bodyBytes);
		// The table may have changed while the body arrived: look it up again.
		const old = find(ctx);
		if (body?.version !== old.version) throw new HttpError(409, "conflict", "This roll table has changed in the meantime");
		await store.rollTables.put({...old, version: old.version + 1, updatedAt: new Date().toISOString(), data: parseDmTable(body)});
		send(ctx, 200);
	});

	route("DELETE", "/api/roll-tables/:tableId", async ctx => {
		await store.rollTables.delete(find(ctx).id);
		send(ctx, 200);
	});
}
