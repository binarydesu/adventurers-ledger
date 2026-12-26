// The clocks of a party: the DM shows the progress of a danger or a plan with them. As with the notes, each clock is
// for the DM only or for every member of the party. A player gets no hidden clock, neither in an answer nor in a live
// update, and also no update that says that a hidden clock changed.

import {readJson, sendJson, HttpError} from "./http.js";
import {newId, isId} from "./store.js";
import {CLOCK_LIMITS, parseClockFields} from "../shared/clocks.js";

const BODY_BYTES = 4096;

/** Clocks of a party. Parties from older versions have none. */
const clocksOf = party => party.clocks || [];

/** Register the routes. The caller passes its helpers, as for the notes. */
export function registerClocks (router, {store, live, getParty, limit}) {
	/** `before` and `after`: the clock as it was and as it is. Null for "did not exist" and "was deleted". */
	const publishChange = (party, before, after) => live.publishEach(party.id, "clocks", c => {
		if (c.userId === party.dmId || after?.visible) return after ? {op: "upsert", clock: after} : {op: "delete", id: before.id};
		// A player that has seen the clock must lose it when it becomes hidden or is deleted.
		return before?.visible ? {op: "delete", id: before.id} : undefined;
	});

	/** A route that changes one clock. `change(old, body)` returns the new one, or null to delete it. */
	const route = (method, path, change) => router.add(method, path, async ctx => {
		getParty(ctx, ctx.params.id, {dm: true}); // reject early: players learn nothing from the body
		limit(`clocks:${ctx.user.id}`, 240, 60e3);
		const body = method === "DELETE" ? null : await readJson(ctx.req, BODY_BYTES);
		// The party may have changed while the body arrived: look it up again.
		const {party} = getParty(ctx, ctx.params.id, {dm: true});
		const old = isId(ctx.params.clockId) ? clocksOf(party).find(c => c.id === ctx.params.clockId) : null;
		if (!old) throw new HttpError(404, "not_found", "Clock not found");
		const clock = change(old, body);
		party.clocks = clocksOf(party).flatMap(c => (c !== old ? [c] : clock ? [clock] : []));
		await store.parties.put(party);
		publishChange(party, old, clock);
		sendJson(ctx.res, 200, clock ? {clock} : {ok: true});
	});

	router.add("GET", "/api/parties/:id/clocks", async ctx => {
		const {party, role} = getParty(ctx, ctx.params.id);
		sendJson(ctx.res, 200, {clocks: clocksOf(party).filter(c => role === "dm" || c.visible)});
	});

	router.add("POST", "/api/parties/:id/clocks", async ctx => {
		getParty(ctx, ctx.params.id, {dm: true});
		limit(`clocks:${ctx.user.id}`, 240, 60e3);
		const fields = parseClockFields(await readJson(ctx.req, BODY_BYTES));
		const {party} = getParty(ctx, ctx.params.id, {dm: true});
		if (clocksOf(party).length >= CLOCK_LIMITS.count) throw new HttpError(400, "too_many", `A party can have ${CLOCK_LIMITS.count} clocks at most`);
		const clock = {id: newId(), name: fields.name, steps: fields.steps, value: 0, visible: fields.visible, version: 1, createdAt: new Date().toISOString()};
		party.clocks = [...clocksOf(party), clock];
		await store.parties.put(party);
		publishChange(party, null, clock);
		sendJson(ctx.res, 201, {clock});
	});

	// The value stays. With fewer steps than before, a clock can become full.
	route("PUT", "/api/parties/:id/clocks/:clockId", (old, body) => {
		const fields = parseClockFields(body);
		return {...old, ...fields, value: Math.min(old.value, fields.steps), version: old.version + 1};
	});

	// One step, and not the new value: two fast clicks, or two tabs, count both.
	route("POST", "/api/parties/:id/clocks/:clockId/move", (old, body) => {
		if (body?.by !== 1 && body?.by !== -1) throw new HttpError(400, "invalid", "A clock moves by one step");
		return {...old, value: Math.max(0, Math.min(old.steps, old.value + body.by)), version: old.version + 1};
	});

	route("DELETE", "/api/parties/:id/clocks/:clockId", () => null);
}
