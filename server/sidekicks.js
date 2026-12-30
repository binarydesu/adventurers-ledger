// The sidekicks of a party: NPCs of its DM that travel with it (shared/npc/sidekick-share.js). This is the only part of an
// NPC that a player can get, and only while the DM shares it. The access is not stored anywhere else: each answer and each
// live event asks `mayUse` again. A player gets what `playerCard` builds from a list of fields, and never the NPC itself.
// For a sidekick that a player may not see, the answer is the same as for one that does not exist.

import {HttpError, readJson, sendJson} from "./http.js";
import {initiativeViews} from "./initiative-view.js";
import {EVERYBODY, dmCard, playerCard, shownSidekick, sidekickHp} from "../shared/npc/sidekick-share.js";
import {npcStat} from "../shared/npc/npc.js";
import {changeHp} from "../shared/hp-change.js";

const BODY_BYTES = 1024;

/** A player of the party. The DM can have a character in the party too, but is no player. */
const isPlayer = (party, userId) => userId !== party.dmId && party.members.some(m => m.userId === userId);

/** The end of a membership ends the share with this player, so that it does not come back when the player joins again. */
export function endShares (party, userId) {
	if (isPlayer(party, userId) || !party.sidekicks?.some(x => x.sharedWith === userId)) return;
	const withoutShare = x => (x.sharedWith === userId ? {...x, sharedWith: null, version: x.version + 1} : x);
	party.sidekicks = party.sidekicks.map(withoutShare);
}

/** Whether an NPC is a sidekick that travels with the party. */
export const travels = (party, doc) => Boolean(doc) && doc.ownerId === party.dmId && Boolean(doc.data.sidekick?.parties.some(p => p.id === party.id));

/** What the routes of a party ask about its sidekicks and its initiative list. */
export function sidekicksIn ({store, live}) {
	const entryOf = (party, npcId) => party.sidekicks?.find(x => x.npcId === npcId) || {npcId, sharedWith: null, hp: null, version: 0};
	const change = (party, npcId, fields) => {
		const old = entryOf(party, npcId);
		party.sidekicks = [...(party.sidekicks || []).filter(x => x.npcId !== npcId), {...old, ...fields, version: old.version + 1}];
	};
	/** The NPC with this id, when it is a sidekick of this party. */
	const find = (party, npcId) => {
		const doc = typeof npcId === "string" ? store.npcs.get(npcId) : null;
		return travels(party, doc) ? doc : null;
	};
	const mayUse = (party, npcId, userId) => {
		if (!find(party, npcId)) return false;
		if (userId === party.dmId) return true;
		const {sharedWith} = entryOf(party, npcId);
		return isPlayer(party, userId) && (sharedWith === EVERYBODY || sharedWith === userId);
	};
	/** The sidekick as this user sees it, or null. */
	const view = (party, npcId, userId) => {
		if (!mayUse(party, npcId, userId)) return null;
		const doc = find(party, npcId);
		return userId === party.dmId ? dmCard(doc, entryOf(party, npcId)) : playerCard(doc, entryOf(party, npcId));
	};
	const setHp = (party, npcId, {hp, tempHp}) => {
		const max = npcStat(find(party, npcId).data).hp;
		change(party, npcId, {hp: hp >= max ? null : hp, tempHp: tempHp || undefined});
	};
	const same = (a, b) => JSON.stringify({...a, version: 0}) === JSON.stringify({...b, version: 0});
	const initiative = initiativeViews({find, mayUse, entryOf});
	/** Everybody gets the list as they may see it. */
	const publishInitiative = party => live.publishEach(party.id, "initiative", ({userId}) => initiative.view(party, userId));
	/**
	 * Call it before a change. The function that it returns tells the live streams what is different for each of them after
	 * it, also in the initiative. Who sees no difference gets nothing.
	 */
	const watch = (party, npcId) => {
		const inList = party.initiative.combatants.some(c => c.sidekick && c.npcId === npcId);
		const list = userId => JSON.stringify({...initiative.view(party, userId), version: 0});
		const users = new Set([party.dmId, ...party.members.map(m => m.userId)]);
		const before = new Map([...users].map(id => [id, view(party, npcId, id)]));
		// Most NPCs are no sidekicks, and most sidekicks are not in this party.
		const isSeen = () => [...before.values()].some(Boolean) || find(party, npcId);
		const lists = new Map(inList ? [...users].map(id => [id, list(id)]) : []);
		const tellCards = () => isSeen() && live.publishEach(party.id, "sidekicks", ({userId}) => {
			const [old, now] = [before.get(userId) ?? null, view(party, npcId, userId)];
			if (!now) return old ? {op: "delete", id: npcId} : undefined;
			return old && same(old, now) ? undefined : {op: "upsert", sidekick: now};
		});
		return () => {
			tellCards();
			if (!inList || [...users].every(id => lists.get(id) === list(id))) return;
			// A new version, so that an older answer to the DM that is still on its way does not count.
			party.initiative = {...party.initiative, version: (party.initiative.version || 0) + 1};
			live.publishEach(party.id, "initiative", ({userId}) => (lists.get(userId) === list(userId) ? undefined : initiative.view(party, userId)));
		};
	};
	return {find, mayUse, view, watch, change, setHp, entryOf, initiative, publishInitiative};
}

/** Register the routes. `sidekicks` comes from `sidekicksIn`. */
export function registerSidekicks (router, {store}, {getParty, limit, sidekicks}) {
	/** A route for one sidekick. `run` changes the party. The answer has the sidekick as this user sees it. */
	const route = (method, path, {dm = false}, run) => router.add(method, path, async ctx => {
		getParty(ctx, ctx.params.id, {dm}); // reject early
		limit(`sidekicks:${ctx.user.id}`, 240, 60e3);
		const body = await readJson(ctx.req, BODY_BYTES);
		// The DM can end the access while the body arrives: look again.
		const {party} = getParty(ctx, ctx.params.id, {dm});
		const {npcId} = ctx.params;
		if (!sidekicks.mayUse(party, npcId, ctx.user.id)) throw new HttpError(404, "not_found", "Sidekick not found");
		const tell = sidekicks.watch(party, npcId);
		run(party, npcId, body);
		tell();
		await store.parties.put(party);
		sendJson(ctx.res, 200, {sidekick: sidekicks.view(party, npcId, ctx.user.id)});
	});

	router.add("GET", "/api/parties/:id/sidekicks", async ctx => {
		const {party} = getParty(ctx, ctx.params.id);
		const shown = store.npcs.all().map(x => sidekicks.view(party, x.id, ctx.user.id)).filter(Boolean);
		sendJson(ctx.res, 200, {sidekicks: shown.sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1))});
	});

	// "5 damage" and not the new value: two players who change it at the same time both count.
	route("POST", "/api/parties/:id/sidekicks/:npcId/hp", {}, (party, npcId, body) => {
		const max = npcStat(sidekicks.find(party, npcId).data).hp;
		if (max == null) throw new HttpError(400, "invalid", "This sidekick has no hit points as a number");
		const entry = sidekicks.entryOf(party, npcId);
		const next = changeHp({hp: sidekickHp(entry.hp, max), tempHp: entry.tempHp}, max, body || {});
		if (next === null) {
			throw new HttpError(400, "invalid", "A change of the hit points is damage, healing, temporary hit points or a new value, with a whole number");
		}
		sidekicks.setHp(party, npcId, next);
	});

	route("PUT", "/api/parties/:id/sidekicks/:npcId", {dm: true}, (party, npcId, body) => {
		const sharedWith = body?.sharedWith;
		const isOnePlayer = typeof sharedWith === "string" && isPlayer(party, sharedWith);
		if (sharedWith !== null && sharedWith !== EVERYBODY && !isOnePlayer) {
			throw new HttpError(400, "invalid", "Share a sidekick with nobody, with all players or with one player of the party");
		}
		sidekicks.change(party, npcId, {sharedWith});
	});

	return followNpc(store, sidekicks);
}

/**
 * Call the function that it returns before an NPC changes, for example by the DM or by a restore. That one returns the
 * function for after the change, which tells the parties about it. A sidekick that does not travel with a party any more
 * loses its share and its hit points there.
 */
export function followNpc (store, sidekicks) {
	return ({ownerId, id}) => {
		const parties = store.parties.all().filter(p => p.dmId === ownerId).map(party => {
			const doc = sidekicks.find(party, id);
			return [party, sidekicks.watch(party, id), sidekicks.initiative.current(party), Boolean(doc) && !shownSidekick(doc).token];
		});
		return () => Promise.all(parties.map(([party, tell, last, noPicture]) => {
			const old = party.initiative;
			const lost = !sidekicks.find(party, id);
			const kept = lost && party.sidekicks?.some(x => x.npcId === id);
			const isIt = c => c.sidekick && c.npcId === id;
			const fights = lost && last.combatants.some(isIt);
			if (kept) party.sidekicks = party.sidekicks.filter(x => x.npcId !== id);
			// In the fight, it goes on as a monster with its last values. A picture that the players did not get stays away.
			const asMonster = ({sidekick, ...c}) => (noPicture && !c.revealed ? {...c, token: null} : c);
			if (fights) {
				const combatants = old.combatants.map(c => (isIt(c) ? asMonster(last.combatants.find(x => x.id === c.id)) : c));
				party.initiative = {...old, combatants};
			}
			tell();
			return kept || party.initiative !== old ? store.parties.put(party) : null;
		}));
	};
}
