// What the routes of several subjects share: who may see and change a document, and how it goes to the client.
import {inviteCode} from "./backup-party.js";
import {HttpError} from "./http.js";
import {sidekicksIn} from "./sidekicks.js";
import {websiteOfSource} from "./website.js";
import {stampChanges, withoutPrivate} from "../shared/character-fields.js";
import {characterEvent, lookOf} from "../shared/character.js";
import {EMPTY_INITIATIVE} from "../shared/initiative.js";
import {levelIsReady, levelProblem} from "../shared/leveling.js";
import {readVariants} from "../shared/variants.js";

/** Whether a party decides when its members get a level. */
export const isLocked = leveling => Boolean(leveling) && leveling.mode !== "free";

/** The user of a request, and the rights for a party and a character. */
function accessHelpers (deps) {
	const {cfg, store, auth, data, limiter} = deps;

	const requireUser = ctx => {
		if (!ctx.user) throw new HttpError(401, "unauthenticated", "Please sign in");
		return ctx.user;
	};
	const requireAdmin = ctx => {
		const u = requireUser(ctx);
		if (u.role !== "admin") throw new HttpError(403, "forbidden", "Admin only");
		return u;
	};
	const limit = (key, capacity, windowMs) => {
		if (!limiter.take(key, capacity, windowMs)) throw new HttpError(429, "rate_limited", "Too many requests, please slow down");
	};
	const settings = () => ({
		registration: store.settings.data.registration || cfg.registration,
		registrationCode: store.settings.data.registrationCode ?? cfg.registrationCode,
		// Who may upload homebrew: "admins" (default) or every signed-in "users".
		homebrewUploads: store.settings.data.homebrewUploads === "users" ? "users" : "admins",
	});

	/**
	 * The 5etools website for links in the browser. FIVETOOLS_PUBLIC_URL fixes it. Without that, an admin can set
	 * an address, and an empty one means: the web address of the data source, where that is a website.
	 */
	const website = () => ({
		url: store.settings.data.websiteUrl || "",
		links: store.settings.data.websiteLinks !== false,
		automatic: websiteOfSource(data.loader?.describe()),
		fixed: cfg.fivetoolsPublicUrl,
	});
	const websiteLink = () => {
		const w = website();
		return w.fixed || (w.links ? w.url || w.automatic : null);
	};

	const partyRole = (party, user) => {
		if (!party || !user) return null;
		if (party.dmId === user.id) return "dm";
		if (party.members.some(m => m.userId === user.id)) return "member";
		return null;
	};
	// A route with a body calls `getParty` or `getChar` twice: to reject early, and again after the body. The document can
	// have changed or be gone by then, and a save would bring it back.
	const getParty = (ctx, id, {dm = false} = {}) => {
		const user = requireUser(ctx);
		const party = store.parties.get(id);
		const role = partyRole(party, user);
		if (!party || !role) throw new HttpError(404, "not_found", "Party not found");
		if (dm && role !== "dm") throw new HttpError(403, "forbidden", "Only the DM can do that");
		return {party, role};
	};
	const charAccess = (user, doc) => {
		if (!doc || !user) return null;
		if (doc.ownerId === user.id) return "owner";
		if (doc.partyId) {
			const p = store.parties.get(doc.partyId);
			if (p?.dmId === user.id && p.members.some(m => m.characterId === doc.id)) return "dm";
			if (p && p.members.some(m => m.userId === user.id) && p.members.some(m => m.characterId === doc.id)) return "partymember";
		}
		return null;
	};
	// The equipment shop belongs to the game master, who uses it for the own characters. A player sees no shop:
	// not for a character in somebody else's party, and not for one outside every party.
	const mayShop = (user, doc) => {
		if (doc.ownerId !== user.id) return false;
		if (doc.partyId) return store.parties.get(doc.partyId)?.dmId === user.id;
		return user.role === "admin" || store.parties.all().some(p => p.dmId === user.id);
	};
	// The party may keep players from adding items on their own sheet. The DM still can, and so can a character
	// outside every party. The sheet follows this. It is a rule of the table: a save of the sheet is not checked,
	// because the starting equipment of the builder arrives the same way.
	const mayAddItems = (user, doc) => {
		if (doc.ownerId !== user.id) return false;
		const p = doc.partyId ? store.parties.get(doc.partyId) : null;
		return !p || p.playersAddItems !== false || p.dmId === user.id;
	};
	const getChar = (ctx, id, need) => {
		const user = requireUser(ctx);
		const doc = store.characters.get(id);
		const access = charAccess(user, doc);
		if (!doc || !access) throw new HttpError(404, "not_found", "Character not found");
		const ok = {read: ["owner", "dm", "partymember"], state: ["owner", "dm"], write: ["owner"]}[need];
		if (!ok.includes(access)) throw new HttpError(403, "forbidden", "Not allowed");
		return {doc, access};
	};
	const usernameOf = id => auth.findUser(id)?.username || "?";

	return {requireUser, requireAdmin, limit, settings, website, websiteLink, partyRole, getParty, mayShop, mayAddItems, getChar, usernameOf};
}

/** A character for the client, and the rules of its party for a change. */
function characterHelpers (deps) {
	const {store, live} = deps;

	/** The party of a character. In the static edition it can be at the table of another browser (`awayParty`). */
	const partyOf = doc => (doc.partyId ? store.parties.get(doc.partyId) || deps.awayParty?.(doc.partyId) || null : null);
	/** Whether the party opens a level for the character now. Null without a rule: then the experience points decide. */
	const levelReady = doc => {
		const party = partyOf(doc);
		if (!party?.leveling || party.leveling.mode === "free") return null;
		const granted = party.members.find(m => m.characterId === doc.id)?.level;
		return levelIsReady({leveling: party.leveling, granted, level: doc.data.levels.length, xp: doc.data.state?.xp});
	};
	const charListItem = doc => ({
		id: doc.id,
		name: doc.data.name,
		ruleset: doc.data.ruleset,
		partyId: doc.partyId || null,
		updatedAt: doc.updatedAt,
		version: doc.version,
		summary: doc.summary || null,
		levelReady: levelReady(doc),
		xp: doc.data.state?.xp ?? null,
		...lookOf(doc.data),
	});
	/** The journal and the plan are private: the DM and the other players of the party get the character without them. */
	const visibleData = (doc, access) => {
		return access === "owner" ? doc.data : withoutPrivate(doc.data);
	};
	/** The rule of the party for the levels of a character, or null. The game master is free with the own characters. */
	const levelRule = (doc, user) => {
		const party = partyOf(doc);
		if (!party?.leveling || party.dmId === user.id) return null;
		return {leveling: party.leveling, granted: party.members.find(m => m.characterId === doc.id)?.level, xp: doc.data.state?.xp};
	};
	/** Why the party does not let the user change this field, or null. */
	const heldBy = (rule, doc, field, value) => {
		if (!rule) return null;
		if (field === "levels") return levelProblem(doc.data.levels, value || [], rule);
		return field === "state.xp" && rule.leveling.mode === "xp" ? "xp" : null;
	};
	/** Replace the data of a character, with the time of each field that changes. Every change of the server uses it. */
	const setData = (doc, next) => {
		doc.times = stampChanges(doc.times, doc.data, next, {now: Date.now()});
		doc.data = next;
	};
	const keepXp = ({xp: _xp, ...state}, doc) => (doc.data.state?.xp == null ? state : {...state, xp: doc.data.state.xp});
	const publishCharacter = doc => {
		if (doc.partyId) live.publish(doc.partyId, "character", characterEvent(doc));
	};

	return {partyOf, charListItem, visibleData, levelRule, heldBy, setData, keepXp, publishCharacter};
}

/** A party for the client, and its members. */
function partyHelpers (deps, helpers) {
	const {store, live} = deps;
	const {usernameOf} = helpers;

	const sidekicks = sidekicksIn(deps);

	/**
	 * After one of the two saves of a join or a leave failed: the other document also goes back, so the same request
	 * works again. `member` is the row that the party had before, or null.
	 */
	const undoMember = (partyId, characterId, member) => {
		const party = store.parties.get(partyId);
		const doc = store.characters.get(characterId);
		if (!party || !doc || (doc.partyId && doc.partyId !== partyId)) return null;
		const saves = [];
		if (party.members.some(m => m.characterId === characterId) !== Boolean(member)) {
			party.members = member ? [...party.members, member] : party.members.filter(m => m.characterId !== characterId);
			saves.push(store.parties.put(party));
		}
		if (Boolean(doc.partyId) !== Boolean(member)) {
			doc.partyId = member ? partyId : null;
			saves.push(store.characters.put(doc));
		}
		return Promise.all(saves);
	};

	/** After a character is no member any more: without another one, its player is not in the party. The DM always is. */
	const afterMember = (party, userId) => {
		if (userId !== party.dmId && !party.members.some(m => m.userId === userId)) live.kick(party.id, userId);
	};

	const partyView = (party, role, user) => {
		const members = party.members.map(m => {
			const c = store.characters.get(m.characterId);
			return c && {
				characterId: c.id,
				userId: m.userId,
				player: usernameOf(m.userId),
				name: c.data.name,
				summary: c.summary,
				state: c.data.state,
				...lookOf(c.data),
				version: c.version,
				level: c.data.levels.length,
				granted: m.level ?? null,
			};
		}).filter(Boolean);
		return {
			id: party.id,
			name: party.name,
			ruleset: party.ruleset,
			sourcePolicy: party.sourcePolicy,
			playersAddItems: party.playersAddItems !== false,
			leveling: party.leveling || null,
			variants: readVariants(party.variants),
			dm: usernameOf(party.dmId),
			dmId: party.dmId,
			role,
			inviteCode: role === "dm" ? party.inviteCode : undefined,
			members,
			createdAt: party.createdAt,
			signal: party.signal || null,
			myCharacters: party.members.filter(m => m.userId === user.id).map(m => m.characterId),
		};
	};

	const levelOf = m => store.characters.get(m.characterId)?.data.levels.length || 1;

	/** What a party has at its start, besides its name and its rules. */
	const emptyParty = user => ({
		dmId: user.id,
		inviteCode: inviteCode(),
		members: [],
		log: [],
		initiative: {...EMPTY_INITIATIVE, combatants: []},
		createdAt: new Date().toISOString(),
	});

	return {sidekicks, undoMember, afterMember, partyView, levelOf, emptyParty};
}

/** One object with all helpers. Each file with routes takes what it needs. */
export function apiHelpers (deps) {
	const access = accessHelpers(deps);
	return {...access, ...characterHelpers(deps), ...partyHelpers(deps, access)};
}
