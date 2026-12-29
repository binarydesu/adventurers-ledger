// Routes for the initiative of a party. The checks of a list are in initiative-state.js.
import {HttpError, readJson, sendJson} from "./http.js";
import {readInitiative} from "./initiative-state.js";
import {newId} from "./store.js";
import {addCombatants, isRunning, newSidekick, readInit, setInits} from "../shared/initiative.js";
import {dmCard} from "../shared/npc/sidekick-share.js";

export function registerInitiative (router, deps, helpers) {
	const {store} = deps;
	const {limit, getParty, sidekicks} = helpers;

	const validateInitiative = (body, party) => ({
		...readInitiative(body, {
			fail: message => new HttpError(400, "invalid", message),
			isMember: id => party.members.some(m => m.characterId === id),
			isSidekick: id => Boolean(sidekicks.find(party, id)),
		}),
		version: (party.initiative?.version || 0) + 1,
	});

	router.add("GET", "/api/parties/:id/initiative", async ctx => {
		const {party} = getParty(ctx, ctx.params.id);
		sendJson(ctx.res, 200, {initiative: sidekicks.initiative.view(party, ctx.user.id)});
	});

	router.add("PUT", "/api/parties/:id/initiative", async ctx => {
		getParty(ctx, ctx.params.id, {dm: true}); // reject early
		limit(`init:${ctx.user.id}`, 240, 60e3);
		const body = await readJson(ctx.req, 128 * 1024);
		const {party} = getParty(ctx, ctx.params.id, {dm: true});
		// Another writer was faster, for example a player who sent a roll. The client puts its changes on top and sends again.
		if (body.version !== undefined && body.version !== (party.initiative.version || 0)) return sendJson(ctx.res, 200, {initiative: sidekicks.initiative.current(party), stale: true});
		party.initiative = validateInitiative(body.initiative, party);
		party.initiative = sidekicks.initiative.current(party);
		await store.parties.put(party);
		sidekicks.publishInitiative(party);
		sendJson(ctx.res, 200, {initiative: sidekicks.initiative.current(party)});
	});

	router.add("POST", "/api/parties/:id/initiative/submit", async ctx => {
		getParty(ctx, ctx.params.id); // reject early
		limit(`init:${ctx.user.id}`, 240, 60e3);
		const body = await readJson(ctx.req, 4096);
		const {party} = getParty(ctx, ctx.params.id);
		const value = readInit(body.value);
		// A player also sends the value of a sidekick that the DM shares.
		const forSidekick = body.sidekickId != null;
		if (forSidekick && !sidekicks.mayUse(party, body.sidekickId, ctx.user.id)) throw new HttpError(404, "not_found", "Sidekick not found");
		const m = forSidekick ? null : party.members.find(x => x.characterId === body.characterId && x.userId === ctx.user.id);
		if (!forSidekick && !m) throw new HttpError(403, "forbidden", "Not your character");
		if (value == null) throw new HttpError(400, "invalid", "The initiative must be a number");
		const existing = party.initiative.combatants.find(c => (forSidekick ? c.sidekick && c.npcId === body.sidekickId : c.kind === "pc" && c.characterId === m.characterId));
		const running = isRunning(party.initiative);
		if (existing) party.initiative = setInits(party.initiative, {[existing.id]: value});
		else {
			if (party.initiative.combatants.length >= 60) throw new HttpError(400, "invalid", "The initiative list is full");
			const doc = m && store.characters.get(m.characterId);
			const added = forSidekick ? {...newSidekick(dmCard(sidekicks.find(party, body.sidekickId), sidekicks.entryOf(party, body.sidekickId)), newId), init: value, note: null, monsterKey: null}
				: {id: newId(), kind: "pc", name: doc?.data.name || "?", characterId: m.characterId, init: value, initBonus: doc?.summary?.initiative || 0, conditions: [], hidden: false, note: null};
			party.initiative = addCombatants(party.initiative, [added]);
		}
		party.initiative.started = running;
		party.initiative.version = (party.initiative.version || 0) + 1;
		await store.parties.put(party);
		sidekicks.publishInitiative(party);
		sendJson(ctx.res, 200, {ok: true});
	});
}
