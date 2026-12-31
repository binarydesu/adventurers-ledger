// Routes for a party: its settings, its members, and what the DM sends to them.
import {allSaved, sourcePolicyField, strField, textOf} from "./api-fields.js";
import {isLocked} from "./api-helpers.js";
import {INVITE_RE, inviteCode, PARTY_CONTENT} from "./backup-party.js";
import {HttpError, readJson, sendJson, timingSafeEqualStr} from "./http.js";
import {endShares} from "./sidekicks.js";
import {newId} from "./store.js";
import {moveToTrash} from "./trash.js";
import {lookOf} from "../shared/character.js";
import {linkCharacter} from "../shared/initiative.js";
import {countedXp, LevelingError, MAX_XP, parseLeveling} from "../shared/leveling.js";
import {withoutPlayers} from "../shared/npc/sidekick-share.js";
import {areVariants, readVariants} from "../shared/variants.js";

/** The party itself, and the stream of its changes. */
export function registerParties (router, deps, helpers) {
	const {store, live} = deps;
	const {requireUser, limit, partyRole, getParty, usernameOf, partyView, emptyParty, levelOf} = helpers;

	const checkedLeveling = input => {
		try {
			return parseLeveling(input);
		} catch (e) {
			if (e instanceof LevelingError) throw new HttpError(400, "invalid", e.message);
			throw e;
		}
	};

	const charactersOf = members => members.map(m => store.characters.get(m.characterId)).filter(Boolean);

	/** A character in the row of its party: the name and the picture. */
	const faceOf = c => ({
		characterId: c.id,
		name: c.data.name,
		summary: {classes: c.summary?.classes, species: c.summary?.species},
		...lookOf(c.data),
	});

	router.add("GET", "/api/parties", async ctx => {
		const user = requireUser(ctx);
		const list = store.parties.all().filter(p => partyRole(p, user)).map(p => ({
			id: p.id,
			name: p.name,
			ruleset: p.ruleset,
			role: partyRole(p, user),
			dm: usernameOf(p.dmId),
			members: p.members.length,
			faces: charactersOf(p.members.slice(0, 8)).map(faceOf),
		}));
		sendJson(ctx.res, 200, {parties: list});
	});

	router.add("POST", "/api/parties", async ctx => {
		const user = requireUser(ctx);
		limit(`partycreate:${user.id}`, 10, 60 * 60e3);
		const body = await readJson(ctx.req);
		const party = {
			id: newId(),
			name: strField(body.name, 80, "name", {required: true}),
			ruleset: body.ruleset === "2014" ? "2014" : "2024",
			sourcePolicy: sourcePolicyField(body.sourcePolicy),
			...emptyParty(user),
		};
		await store.parties.put(party);
		sendJson(ctx.res, 201, {party: partyView(party, "dm", user)});
	});

	router.add("GET", "/api/parties/:id", async ctx => {
		const {party, role} = getParty(ctx, ctx.params.id);
		sendJson(ctx.res, 200, {party: partyView(party, role, ctx.user)});
	});

	router.add("PUT", "/api/parties/:id", async ctx => {
		getParty(ctx, ctx.params.id, {dm: true}); // reject early
		limit(`partywrite:${ctx.user.id}`, 120, 60e3);
		const body = await readJson(ctx.req);
		const {party} = getParty(ctx, ctx.params.id, {dm: true});
		if (body.playersAddItems != null && typeof body.playersAddItems !== "boolean") {
			throw new HttpError(400, "invalid", "playersAddItems must be true or false");
		}
		if (body.variants !== undefined && !areVariants(body.variants)) throw new HttpError(400, "invalid", "Unknown variant of the rules");
		if (body.name != null) party.name = strField(body.name, 80, "name", {required: true});
		if (body.variants !== undefined) {
			const variants = readVariants(body.variants);
			if (variants) party.variants = variants;
			else delete party.variants;
		}
		if (body.playersAddItems != null) party.playersAddItems = body.playersAddItems;
		if (body.leveling !== undefined) {
			const leveling = checkedLeveling(body.leveling);
			// Each member keeps the level that it has when the rule starts.
			if (isLocked(leveling) && !isLocked(party.leveling)) for (const m of party.members) m.level = levelOf(m);
			if (!isLocked(leveling)) for (const m of party.members) delete m.level;
			if (leveling) party.leveling = leveling;
			else delete party.leveling;
		}
		if (body.sourcePolicy != null) party.sourcePolicy = sourcePolicyField(body.sourcePolicy);
		if (body.ruleset != null && body.ruleset !== party.ruleset) {
			if (party.members.length) throw new HttpError(400, "invalid", "Remove all characters before changing the ruleset");
			party.ruleset = body.ruleset === "2014" ? "2014" : "2024";
		}
		await store.parties.put(party);
		live.publish(party.id, "party", {reload: true});
		sendJson(ctx.res, 200, {party: partyView(party, "dm", ctx.user)});
	});

	router.add("POST", "/api/parties/:id/invite", async ctx => {
		const {party} = getParty(ctx, ctx.params.id, {dm: true});
		limit(`partywrite:${ctx.user.id}`, 120, 60e3);
		party.inviteCode = inviteCode();
		await store.parties.put(party);
		sendJson(ctx.res, 200, {inviteCode: party.inviteCode});
	});

	router.add("DELETE", "/api/parties/:id", async ctx => {
		const {party} = getParty(ctx, ctx.params.id, {dm: true});
		limit(`partywrite:${ctx.user.id}`, 120, 60e3);
		// No `await` before the party is gone: a second request must not find it.
		const freed = charactersOf(party.members);
		for (const c of freed) c.partyId = null;
		live.publish(party.id, "party", {deleted: true});
		// A restored party has the same id. An open stream of a former member must not hear of it.
		for (const userId of new Set(party.members.map(m => m.userId))) live.kick(party.id, userId);
		// The invite, the keys of the players, the fight and the dice log do not go to the trash.
		const keys = ["id", "name", "ruleset", "sourcePolicy", "createdAt", ...PARTY_CONTENT].filter(k => party[k] !== undefined);
		const doc = Object.fromEntries(keys.map(k => [k, party[k]]));
		if (doc.sidekicks) doc.sidekicks = withoutPlayers(doc.sidekicks);
		const kept = moveToTrash(store, "party", party.dmId, doc);
		await allSaved([...freed.map(c => store.characters.put(c)), store.parties.delete(party.id, {after: kept})], () => {
			if (!store.parties.get(party.id)) return null;
			// The party is there again, so its characters belong to it again.
			const free = charactersOf(party.members).filter(c => !c.partyId);
			return Promise.all(free.map(c => store.characters.put(Object.assign(c, {partyId: party.id}))));
		});
		sendJson(ctx.res, 200, {ok: true});
	});

	router.add("GET", "/api/parties/:id/events", async ctx => {
		const {party} = getParty(ctx, ctx.params.id);
		live.subscribe(party.id, ctx.user.id, ctx.req, ctx.res, ctx.sessionKey);
	});
}

/** Characters join a party and leave it. */
export function registerMembers (router, deps, helpers) {
	const {store, live} = deps;
	const {requireUser, limit, partyRole, getParty, getChar, usernameOf, partyView, undoMember, afterMember, sidekicks} = helpers;

	const partyOfCode = text => {
		const code = textOf(text).toUpperCase().trim();
		if (!INVITE_RE.test(code)) throw new HttpError(400, "invalid", "Invalid invite code");
		const party = store.parties.all().find(p => timingSafeEqualStr(p.inviteCode, code));
		if (!party) throw new HttpError(404, "not_found", "No party with this invite code");
		return party;
	};

	// What a new character needs to know about the party that it joins.
	router.add("POST", "/api/parties/look", async ctx => {
		const user = requireUser(ctx);
		limit(`look:${user.id}`, 10, 15 * 60e3);
		limit(`look-ip:${ctx.ip}`, 30, 15 * 60e3);
		const {name, dmId, ruleset, sourcePolicy, variants} = partyOfCode((await readJson(ctx.req)).code);
		sendJson(ctx.res, 200, {party: {name, dm: usernameOf(dmId), ruleset, sourcePolicy, variants: readVariants(variants)}});
	});

	router.add("POST", "/api/parties/join", async ctx => {
		const user = requireUser(ctx);
		limit(`join:${user.id}`, 10, 15 * 60e3);
		limit(`join-ip:${ctx.ip}`, 30, 15 * 60e3);
		const body = await readJson(ctx.req);
		let party = null;
		if (body.partyId && !body.code) {
			// Members and the DM can add further characters without the invite code.
			party = store.parties.get(textOf(body.partyId));
			if (!party || !partyRole(party, user)) throw new HttpError(404, "not_found", "Party not found");
		} else {
			party = partyOfCode(body.code);
		}
		const {doc} = getChar(ctx, textOf(body.characterId), "write");
		if (doc.partyId && doc.partyId !== party.id) throw new HttpError(400, "invalid", "Character is already in another party");
		if (doc.data.ruleset !== party.ruleset) throw new HttpError(400, "ruleset_mismatch", `This party uses the ${party.ruleset} rules`);
		if (party.members.length >= 12) throw new HttpError(400, "invalid", "Party is full (12)");
		const before = party.members.find(m => m.characterId === doc.id) || null;
		if (!before) {
			const level = isLocked(party.leveling) ? {level: Math.max(1, doc.data.levels.length)} : {};
			party.members.push({userId: user.id, characterId: doc.id, joinedAt: new Date().toISOString(), ...level});
		}
		doc.partyId = party.id;
		const fight = party.initiative;
		const linked = linkCharacter(fight, {characterId: doc.id, name: doc.data.name});
		const isLinked = linked !== fight;
		const next = isLinked ? {...linked, version: (fight.version || 0) + 1} : fight;
		party.initiative = next;
		await allSaved([store.characters.put(doc), store.parties.put(party)], () => {
			if (party.initiative === next) party.initiative = fight;
			return undoMember(party.id, doc.id, before);
		});
		live.publish(party.id, "party", {reload: true});
		if (isLinked) sidekicks.publishInitiative(party);
		sendJson(ctx.res, 200, {party: partyView(party, partyRole(party, user), user)});
	});

	router.add("POST", "/api/parties/:id/leave", async ctx => {
		getParty(ctx, ctx.params.id); // reject early
		limit(`partywrite:${ctx.user.id}`, 120, 60e3);
		const body = await readJson(ctx.req);
		const {party, role} = getParty(ctx, ctx.params.id);
		const member = party.members.find(m => m.characterId === body.characterId);
		if (!member) throw new HttpError(404, "not_found", "Character not in party");
		if (role !== "dm" && member.userId !== ctx.user.id) throw new HttpError(403, "forbidden", "Not allowed");
		party.members = party.members.filter(m => m !== member);
		endShares(party, member.userId);
		const c = store.characters.get(member.characterId);
		if (c) c.partyId = null;
		// Both at once: a party that somebody deletes during the first save must not come back.
		await allSaved([c ? store.characters.put(c) : null, store.parties.put(party)], () => undoMember(party.id, member.characterId, member));
		afterMember(party, member.userId);
		live.publish(party.id, "party", {reload: true});
		sendJson(ctx.res, 200, {ok: true});
	});
}

/** Rests, levels and experience points from the DM. */
export function registerSignals (router, deps, helpers) {
	const {store, live} = deps;
	const {limit, getParty, setData, publishCharacter, partyView, levelOf} = helpers;

	/** A number for some members of a party: [[member, number]]. */
	const perMember = (party, input, min, max) => {
		const list = input && typeof input === "object" && !Array.isArray(input) ? Object.entries(input) : [];
		if (!list.length || list.length > party.members.length) throw new HttpError(400, "invalid", "Choose at least one member of the party");
		return list.map(([id, n]) => {
			const member = party.members.find(m => m.characterId === id);
			if (!member) throw new HttpError(404, "not_found", "Character not in party");
			if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, "invalid", `The number must be from ${min} to ${max}`);
			return [member, n];
		});
	};

	// The DM asks the group for a rest, or says that it levels up. The sheets only show it: each player confirms.
	router.add("POST", "/api/parties/:id/signal", async ctx => {
		getParty(ctx, ctx.params.id, {dm: true}); // reject early
		limit(`signal:${ctx.user.id}`, 20, 60e3);
		const body = await readJson(ctx.req, 1024);
		const {party} = getParty(ctx, ctx.params.id, {dm: true});
		if (!["short", "long", "level"].includes(body.kind)) throw new HttpError(400, "invalid", "kind must be short, long or level");
		party.signal = {id: newId(), kind: body.kind, at: new Date().toISOString()};
		await store.parties.put(party);
		live.publish(party.id, "signal", party.signal);
		sendJson(ctx.res, 201, {signal: party.signal});
	});

	// The level that the DM releases for some members. The level that a character has is the lowest, so this also takes
	// a level back that the player did not use yet.
	router.add("POST", "/api/parties/:id/levels", async ctx => {
		getParty(ctx, ctx.params.id, {dm: true}); // reject early
		limit(`levels:${ctx.user.id}`, 60, 60e3);
		const body = await readJson(ctx.req, 4096);
		const {party} = getParty(ctx, ctx.params.id, {dm: true});
		if (!isLocked(party.leveling)) throw new HttpError(400, "invalid", "The players of this party gain levels freely");
		for (const [member, n] of perMember(party, body.levels, 1, 20)) member.level = Math.max(levelOf(member), n);
		await store.parties.put(party);
		live.publish(party.id, "party", {reload: true});
		sendJson(ctx.res, 200, {party: partyView(party, "dm", ctx.user)});
	});

	// Experience points that the DM gives to some members, or takes from them.
	router.add("POST", "/api/parties/:id/xp", async ctx => {
		getParty(ctx, ctx.params.id, {dm: true}); // reject early
		limit(`xp:${ctx.user.id}`, 60, 60e3);
		const body = await readJson(ctx.req, 4096);
		const {party} = getParty(ctx, ctx.params.id, {dm: true});
		for (const [member, n] of perMember(party, body.awards, -MAX_XP, MAX_XP)) {
			const doc = store.characters.get(member.characterId);
			if (!doc) continue;
			const xp = Math.max(0, Math.min(MAX_XP, countedXp(doc.data.state?.xp, doc.data.levels.length, party.leveling?.steps) + n));
			setData(doc, {...doc.data, state: {...doc.data.state, xp}});
			doc.version++;
			doc.updatedAt = new Date().toISOString();
			await store.characters.put(doc);
			publishCharacter(doc);
		}
		sendJson(ctx.res, 200, {party: partyView(party, "dm", ctx.user)});
	});
}
