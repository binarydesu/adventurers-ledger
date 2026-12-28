// REST API. Every handler checks authentication and object-level authorization explicitly.

import fs from "node:fs/promises";
import crypto from "node:crypto";
import path from "node:path";
import {HttpError, oneLine, quoted, readJson, sendJson, timingSafeEqualStr, randomToken} from "./http.js";
import {validateCharacter, validateState, validateSummary, ValidationError, LIMITS} from "../shared/character.js";
import {FieldError, isStateField, mergeChanges, parseChanges, sameValue, stampChanges, withoutPrivate} from "../shared/character-fields.js";
import {rollDice, DiceError} from "../shared/dice.js";
import {lineText} from "../shared/roll-table.js";
import {LevelingError, MAX_XP, countedXp, levelIsReady, levelProblem, parseLeveling} from "../shared/leveling.js";
import {newId, isId} from "./store.js";
import {DataError} from "./data/sanitize.js";
import {HOMEBREW_MAX_FILES} from "./datasvc.js";
import {crToNumber} from "../shared/util.js";
import {areVariants, readVariants} from "../shared/variants.js";
import {SOURCE_ID_RE} from "../shared/engine/sources.js";
import {addCombatants, isRunning, newSidekick, readInit, setInits, turnWithout, EMPTY_INITIATIVE, MAX_COMBATANTS, MAX_REMOVED, MAX_USED_NAMES} from "../shared/initiative.js";
import {IMAGE_PATH_RE} from "./data/loader.js";
import {checkCharacterRoom} from "./character-limit.js";
import {registerNotes} from "./notes.js";
import {registerClocks} from "./clocks.js";
import {registerRollTables} from "./roll-tables.js";
import {registerTreasury} from "./treasury.js";
import {registerLoot} from "./loot.js";
import {registerEncounters} from "./encounters.js";
import {registerNpcs} from "./npcs.js";
import {endShares, registerSidekicks, sidekicksIn} from "./sidekicks.js";
import {dmCard, withoutPlayers} from "../shared/sidekick-share.js";
import {moveToTrash, registerTrash} from "./trash.js";
import {PARTY_CONTENT} from "./backup-party.js";
import {websiteOfSource, cleanWebsiteUrl} from "./website.js";
import {registerBackupApi} from "./backup-api.js";

// Control characters and bidirectional overrides have no place in entry names.
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/;

// The actions of the bulk homebrew route, with the words of their audit lines.
const BREW_ACTIONS = new Map([["delete", "removed"], ["disable", "switched off"], ["enable", "switched on"]]);

const CHAR_MAX_BYTES = 1.5 * 1024 * 1024;
// A save of single fields has the old and the new value of each.
const SAVE_MAX_BYTES = 2 * CHAR_MAX_BYTES;
const SENDER_RE = /^[A-Za-z0-9_-]{8,40}$/;
const LOG_MAX = 200;
const INVITE_RE = /^[A-Z0-9]{8}$/;

function inviteCode () {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
	let s = "";
	for (let i = 0; i < 8; ++i) s += alphabet[crypto.randomInt(alphabet.length)];
	return s;
}

/** A field that must be a text. Anything else counts as empty. */
const textOf = v => (typeof v === "string" ? v : "");

function strField (v, max, name, {required = false} = {}) {
	if (v == null || v === "") {
		if (required) throw new HttpError(400, "invalid", `${name} is required`);
		return null;
	}
	if (typeof v !== "string" || v.length > max) throw new HttpError(400, "invalid", `${name} is invalid`);
	return v;
}

function sourcePolicyField (sp) {
	if (sp == null) return {mode: "all", list: []};
	if (typeof sp !== "object" || !["all", "whitelist", "blacklist"].includes(sp.mode) || !Array.isArray(sp.list) || sp.list.length > 300) throw new HttpError(400, "invalid", "Invalid source policy");
	return {mode: sp.mode, list: sp.list.map(s => strField(s, 80, "source", {required: true}))};
}

export function registerApi (router, deps) {
	const {cfg, store, auth, data, live, images, limiter} = deps;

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

	// --- Party helpers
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
	/** What the lists need to show the picture. The uploaded picture itself has its own address. */
	const lookOf = data => ({portrait: Boolean(data.portrait), picture: data.picture || null, avatar: data.avatar || null, crest: data.crest || null});
	/** The party of a character. In the static edition it can be at the table of another browser (`awayParty`). */
	const partyOf = doc => (doc.partyId ? store.parties.get(doc.partyId) || deps.awayParty?.(doc.partyId) || null : null);
	/** Whether the party opens a level for the character now. Null without a rule: then the experience points decide. */
	const levelReady = doc => {
		const party = partyOf(doc);
		return !party?.leveling || party.leveling.mode === "free" ? null : levelIsReady({leveling: party.leveling, granted: party.members.find(m => m.characterId === doc.id)?.level, level: doc.data.levels.length, xp: doc.data.state?.xp});
	};
	const charListItem = doc => ({id: doc.id, name: doc.data.name, ruleset: doc.data.ruleset, partyId: doc.partyId || null, updatedAt: doc.updatedAt, version: doc.version, summary: doc.summary || null, levelReady: levelReady(doc), xp: doc.data.state?.xp ?? null, ...lookOf(doc.data)});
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
		if (doc.partyId) live.publish(doc.partyId, "character", {id: doc.id, name: doc.data.name, summary: doc.summary, state: doc.data.state, look: lookOf(doc.data), level: doc.data.levels.length, version: doc.version});
	};
	const sidekicks = sidekicksIn(deps);
	const usernameOf = id => auth.findUser(id)?.username || "?";

	// ============================================================================================
	// Session & accounts

	router.add("GET", "/api/health", async ctx => sendJson(ctx.res, 200, {ok: true, data: data.status.state}));

	router.add("GET", "/api/session", async ctx => {
		const s = settings();
		const loopback = !cfg.trustProxy && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(ctx.req.socket.remoteAddress);
		sendJson(ctx.res, 200, {
			setupNeedsToken: auth.users.length === 0 ? !loopback : undefined,
			user: auth.publicUser(ctx.user),
			needsSetup: auth.users.length === 0,
			registration: s.registration,
			homebrewUploads: s.homebrewUploads,
			data: data.status.state,
			// The address of a private website is nothing for a visitor who is not signed in.
			fivetoolsUrl: ctx.user ? websiteLink() : cfg.fivetoolsPublicUrl,
		});
	});

	router.add("POST", "/api/setup", async ctx => {
		limit(`setup:${ctx.ip}`, 5, 15 * 60e3);
		if (auth.users.length) throw new HttpError(409, "already_setup", "Setup already completed");
		const body = await readJson(ctx.req);
		// From the machine itself (no proxy in front) the setup token is not needed.
		const loopback = !cfg.trustProxy && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(ctx.req.socket.remoteAddress);
		if (!loopback && (!deps.setupToken || !timingSafeEqualStr(textOf(body.token).trim(), deps.setupToken))) throw new HttpError(403, "bad_setup_token", "Invalid setup token (see server log)");
		const user = await auth.createUser({username: body.username, password: body.password, role: "admin"});
		deps.consumeSetupToken();
		await auth.createSession(ctx.res, ctx.req, user);
		console.log(`[security] admin account "${user.username}" created`);
		sendJson(ctx.res, 201, {user: auth.publicUser(user)});
	});

	router.add("POST", "/api/register", async ctx => {
		limit(`register:${ctx.ip}`, 5, 60 * 60e3);
		const s = settings();
		if (s.registration === "closed") throw new HttpError(403, "registration_closed", "Registration is closed - ask your admin for an account");
		const body = await readJson(ctx.req);
		if (s.registration === "code" && (!s.registrationCode || !timingSafeEqualStr(textOf(body.code), s.registrationCode))) throw new HttpError(403, "bad_code", "Invalid registration code");
		const user = await auth.createUser({username: body.username, password: body.password});
		await auth.createSession(ctx.res, ctx.req, user);
		console.log(`[security] user "${user.username}" registered from ${oneLine(ctx.ip)}`);
		sendJson(ctx.res, 201, {user: auth.publicUser(user)});
	});

	router.add("POST", "/api/login", async ctx => {
		const body = await readJson(ctx.req);
		const uname = textOf(body.username).toLowerCase().slice(0, 64);
		limit(`login-ip:${ctx.ip}`, 20, 15 * 60e3);
		// Failed attempts count per (account, address), plus a looser per-account budget against
		// guessing from many addresses. A browser that signed in to this account before (device
		// cookie) has its own budget instead, so strangers cannot lock the owner out of it.
		const windowMs = 15 * 60e3;
		const nonce = auth.deviceNonce(ctx.req, uname);
		const budgets = nonce
			? [[`login-fail-dev:${uname}|${nonce}`, 8]]
			: [[`login-fail:${uname}|${ctx.ip}`, 8], [`login-fail-user:${uname}`, 40]];
		if (budgets.some(([key, cap]) => !limiter.available(key, cap, windowMs))) {
			throw new HttpError(429, "rate_limited", "Too many failed sign-ins, please wait a few minutes");
		}
		const user = await auth.checkCredentials(body.username, body.password);
		if (!user) {
			for (const [key, cap] of budgets) limiter.take(key, cap, windowMs);
			console.log(`[security] failed login for ${quoted(uname)} from ${oneLine(ctx.ip)}${nonce ? " (known browser)" : ""}`);
			throw new HttpError(401, "bad_credentials", "Wrong username or password");
		}
		await auth.createSession(ctx.res, ctx.req, user);
		sendJson(ctx.res, 200, {user: auth.publicUser(user)});
	});

	router.add("POST", "/api/logout", async ctx => {
		await auth.destroySession(ctx.res, ctx.req, ctx.sessionKey);
		live.sweep();
		sendJson(ctx.res, 200, {ok: true});
	});

	router.add("POST", "/api/account/password", async ctx => {
		const user = requireUser(ctx);
		limit(`pw:${user.id}`, 5, 15 * 60e3);
		const body = await readJson(ctx.req);
		const ok = await auth.checkCredentials(user.username, textOf(body.current));
		if (!ok) throw new HttpError(401, "bad_credentials", "Current password is wrong");
		await auth.setPassword(user, body.next);
		await auth.destroyUserSessions(user.id, ctx.sessionKey);
		live.sweep();
		console.log(`[security] password changed for "${user.username}"`);
		sendJson(ctx.res, 200, {ok: true});
	});

	// ============================================================================================
	// Admin

	router.add("GET", "/api/admin/users", async ctx => {
		requireAdmin(ctx);
		sendJson(ctx.res, 200, {users: auth.users.map(u => auth.publicUser(u))});
	});

	router.add("POST", "/api/admin/users", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`adminwrite:${admin.id}`, 60, 60e3);
		const body = await readJson(ctx.req);
		const tempPassword = randomToken(12);
		const user = await auth.createUser({username: body.username, password: tempPassword, role: body.role === "admin" ? "admin" : "user", mustChangePassword: true});
		console.log(`[security] admin "${admin.username}" created user "${user.username}"`);
		sendJson(ctx.res, 201, {user: auth.publicUser(user), tempPassword});
	});

	router.add("PATCH", "/api/admin/users/:id", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`adminwrite:${admin.id}`, 60, 60e3);
		const user = auth.findUser(ctx.params.id);
		if (!user) throw new HttpError(404, "not_found", "User not found");
		const body = await readJson(ctx.req);
		let tempPassword = null;
		if (body.role && ["admin", "user"].includes(body.role)) {
			if (user.id === admin.id && body.role !== "admin") throw new HttpError(400, "invalid", "You cannot demote yourself");
			user.role = body.role;
		}
		if (typeof body.disabled === "boolean") {
			if (user.id === admin.id) throw new HttpError(400, "invalid", "You cannot disable yourself");
			user.disabled = body.disabled;
			if (body.disabled) {
				await auth.destroyUserSessions(user.id);
				live.sweep();
			}
		}
		if (body.resetPassword === true) {
			tempPassword = randomToken(12);
			await auth.setPassword(user, tempPassword, {mustChange: true});
			await auth.destroyUserSessions(user.id);
			live.sweep();
		}
		await store.users.save();
		console.log(`[security] admin "${admin.username}" updated user "${user.username}"`);
		sendJson(ctx.res, 200, {user: auth.publicUser(user), tempPassword});
	});

	router.add("GET", "/api/admin/status", async ctx => {
		requireAdmin(ctx);
		const s = settings();
		sendJson(ctx.res, 200, {data: data.statusInfo(), images: await images.usage(), registration: s.registration, registrationCodeSet: Boolean(s.registrationCode), homebrewUploads: s.homebrewUploads, users: auth.users.length, characters: store.characters.all().length, parties: store.parties.all().length});
	});

	router.add("PUT", "/api/admin/settings", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`adminwrite:${admin.id}`, 60, 60e3);
		const body = await readJson(ctx.req);
		if (body.registration && ["open", "code", "closed"].includes(body.registration)) store.settings.data.registration = body.registration;
		if (body.registrationCode !== undefined) {
			const code = body.registrationCode == null ? null : strField(body.registrationCode, 100, "registrationCode");
			if (code && code.length < 8) throw new HttpError(400, "invalid", "Registration code must have at least 8 characters");
			store.settings.data.registrationCode = code;
		}
		if (body.homebrewUploads !== undefined) {
			if (!["admins", "users"].includes(body.homebrewUploads)) throw new HttpError(400, "invalid", "homebrewUploads must be admins or users");
			store.settings.data.homebrewUploads = body.homebrewUploads;
		}
		await store.settings.save();
		console.log(`[audit] settings changed by "${ctx.user.username}"`);
		sendJson(ctx.res, 200, {ok: true, registration: settings().registration, homebrewUploads: settings().homebrewUploads});
	});

	router.add("POST", "/api/admin/data/refresh", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`refresh:${admin.id}`, 3, 10 * 60e3);
		data.rebuild({revalidate: true});
		sendJson(ctx.res, 202, {ok: true});
	});

	router.add("GET", "/api/admin/data/findings", async ctx => {
		requireAdmin(ctx);
		sendJson(ctx.res, 200, data.report?.official || {total: 0, rows: []});
	});

	router.add("GET", "/api/admin/datasource", async ctx => {
		requireAdmin(ctx);
		sendJson(ctx.res, 200, {dataSource: data.publicDataSource(), status: data.statusInfo(), website: website()});
	});

	router.add("PUT", "/api/admin/website", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`website:${admin.id}`, 30, 10 * 60e3);
		const body = await readJson(ctx.req);
		const url = cleanWebsiteUrl(body?.url);
		if (url === null || typeof body.links !== "boolean") throw new HttpError(400, "invalid", "The website needs an address that starts with http:// or https://, or an empty one");
		store.settings.data.websiteUrl = url;
		store.settings.data.websiteLinks = body.links;
		await store.settings.save();
		console.log(`[audit] website links changed by "${admin.username}"`);
		sendJson(ctx.res, 200, {website: website()});
	});

	router.add("PUT", "/api/admin/datasource", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`datasource:${admin.id}`, 10, 10 * 60e3);
		const body = await readJson(ctx.req);
		try {
			await data.configure({mode: body.mode, url: body.url, user: body.user, pass: body.pass, dir: body.dir, imgUrl: body.imgUrl});
		} catch (e) {
			if (e instanceof DataError) throw new HttpError(400, "invalid_datasource", e.message);
			throw e;
		}
		console.log(`[audit] data source changed by "${admin.username}" (${body.mode})`);
		sendJson(ctx.res, 200, {dataSource: data.publicDataSource(), status: data.statusInfo()});
	});

	router.add("POST", "/api/admin/images/clear", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`adminwrite:${admin.id}`, 60, 60e3);
		await images.clear();
		sendJson(ctx.res, 200, {ok: true});
	});

	// ============================================================================================
	// Data

	const compiled = ctx => {
		if (!data.compendium) {
			const {error} = data.status;
			// The text of an error can have a folder or an address of the server.
			throw new HttpError(503, "data_unavailable", !error ? "Data is still loading" : ctx.user.role === "admin" ? error : "The server could not load the rules data. An admin sees the reason on the admin page.");
		}
		return data.compendium;
	};
	/** An answer of the data build: compressed once, and the browser asks again with the ETag. */
	const sendBuilt = (ctx, {json, gzip, etag}) => {
		const headers = {"ETag": etag, "Cache-Control": "private, no-cache", "Vary": "Accept-Encoding"};
		if (ctx.req.headers["if-none-match"] === etag) {
			ctx.res.writeHead(304, headers);
			return ctx.res.end();
		}
		const gz = /\bgzip\b/.test(String(ctx.req.headers["accept-encoding"] || ""));
		ctx.res.writeHead(200, {...headers, "Content-Type": "application/json; charset=utf-8", ...(gz ? {"Content-Encoding": "gzip"} : {})});
		ctx.res.end(gz ? gzip : json);
	};

	router.add("GET", "/api/data/compendium", async ctx => {
		requireUser(ctx);
		sendBuilt(ctx, compiled(ctx));
	});

	router.add("GET", "/api/data/monsters", async ctx => {
		const user = requireUser(ctx);
		limit(`monsters:${user.id}`, 120, 60e3);
		const sp = ctx.url.searchParams;
		// list=1: the whole served bestiary as short rows. The monster browser filters them itself.
		if (sp.get("list") === "1") return sendBuilt(ctx, compiled(ctx).monsterList);
		// k=...&k=...: the entries of a prepared encounter, for the initiative list.
		const keys = sp.getAll("k").slice(0, 30).map(k => k.slice(0, 200));
		if (keys.length) return sendJson(ctx.res, 200, {results: data.monstersByKey(keys)});
		const q = String(sp.get("q") || "").slice(0, 60);
		// Optional filters for Wild Shape forms: type, maxCr, noFly, noSwim.
		const type = String(sp.get("type") || "").toLowerCase();
		const maxCrRaw = String(sp.get("maxCr") || "").slice(0, 8);
		const maxCr = /^\d{1,2}(\/\d)?$/.test(maxCrRaw) ? crToNumber(maxCrRaw) : null;
		const filters = {type: /^[a-z ]{1,30}$/.test(type) ? type : null, maxCr, noFly: sp.get("noFly") === "1", noSwim: sp.get("noSwim") === "1"};
		const max = filters.type || maxCr != null || filters.noFly || filters.noSwim ? 80 : 25;
		sendJson(ctx.res, 200, {results: data.searchMonsters(q, max, filters)});
	});

	// Experience points, encounter budgets and treasure tables, for the pages of the game master.
	router.add("GET", "/api/data/game-tables", async ctx => {
		requireUser(ctx);
		sendBuilt(ctx, compiled(ctx).gameTables);
	});

	// Full stat block of one monster, for companion cards and Wild Shape forms.
	router.add("GET", "/api/data/monster", async ctx => {
		const user = requireUser(ctx);
		limit(`monster:${user.id}`, 300, 60e3);
		const k = String(ctx.url.searchParams.get("k") || "").slice(0, 200);
		compiled(ctx); // without data, nobody knows whether the monster is missing
		const stat = k ? data.getMonsterStat(k) : null;
		if (!stat) throw new HttpError(404, "not_found", "Monster not found");
		sendJson(ctx.res, 200, {monster: stat});
	});

	router.add("GET", "/api/img/*", async ctx => {
		const user = requireUser(ctx);
		let imgPath;
		try {
			imgPath = decodeURIComponent(ctx.params.rest || "");
		} catch {
			throw new HttpError(400, "invalid", "Invalid path");
		}
		if (!IMAGE_PATH_RE.test(imgPath)) throw new HttpError(400, "invalid", "Invalid image path");
		limit(`img:${user.id}`, 600, 60e3);
		// Only pictures that the served data refers to: blocked content keeps its pictures hidden.
		if (!data.imageAllowed(imgPath)) throw new HttpError(404, "not_found", "Image not available");
		const img = await images.get(imgPath);
		if (!img) throw new HttpError(404, "not_found", "Image not available");
		ctx.res.writeHead(200, {"Content-Type": img.type, "Cache-Control": "private, max-age=2592000, immutable", "Content-Length": img.buf.length});
		ctx.res.end(img.buf);
	});

	// ============================================================================================
	// Characters

	router.add("GET", "/api/characters", async ctx => {
		const user = requireUser(ctx);
		const mine = store.characters.all().filter(c => c.ownerId === user.id).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
		sendJson(ctx.res, 200, {characters: mine.map(charListItem)});
	});

	const createCharacter = async ctx => {
		const user = requireUser(ctx);
		limit(`charwrite:${user.id}`, 60, 60e3);
		checkCharacterRoom(store, user.id);
		const body = await readJson(ctx.req, CHAR_MAX_BYTES);
		const dataDoc = validateCharacter(body.data);
		const now = new Date().toISOString();
		const doc = {id: newId(), ownerId: user.id, partyId: null, createdAt: now, updatedAt: now, version: 1, data: dataDoc, summary: validateSummary(body.summary)};
		await store.characters.put(doc);
		sendJson(ctx.res, 201, {character: {...charListItem(doc), data: doc.data}});
	};
	router.add("POST", "/api/characters", createCharacter);

	router.add("GET", "/api/characters/:id", async ctx => {
		const {doc, access} = getChar(ctx, ctx.params.id, "read");
		sendJson(ctx.res, 200, {character: {...charListItem(doc), data: visibleData(doc, access), access, shop: mayShop(ctx.user, doc), addItems: mayAddItems(ctx.user, doc), owner: usernameOf(doc.ownerId)}});
	});

	router.add("GET", "/api/characters/:id/portrait", async ctx => {
		const {doc} = getChar(ctx, ctx.params.id, "read");
		const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/.exec(doc.data.portrait || "");
		if (!m) throw new HttpError(404, "not_found", "No portrait");
		const buf = Buffer.from(m[2], "base64");
		ctx.res.writeHead(200, {"Content-Type": m[1], "Cache-Control": "private, no-cache", "ETag": `"p${doc.version}"`, "Content-Length": buf.length});
		ctx.res.end(buf);
	});

	const checkRuleset = (doc, dataDoc) => {
		const party = partyOf(doc);
		if (party && party.ruleset !== dataDoc.ruleset) throw new HttpError(400, "ruleset_mismatch", "Character ruleset must match the party ruleset");
	};

	// Save the fields that changed. The rules are in shared/character-fields.js: the newest value of each field wins.
	// The DM can change only the play state. The answer has the whole character when the screen of the sender does not
	// match it: the sender did not know the newest version, or the server kept a newer value.
	router.add("PATCH", "/api/characters/:id", async ctx => {
		const user = requireUser(ctx);
		limit(`charsave:${user.id}`, 240, 60e3);
		getChar(ctx, ctx.params.id, "state");
		const body = await readJson(ctx.req, SAVE_MAX_BYTES);
		// The character or the party may have changed while the body arrived. There is no `await` from here to the save.
		const {doc, access} = getChar(ctx, ctx.params.id, "state");
		let changes;
		try {
			changes = parseChanges(body.changes);
		} catch (e) {
			if (e instanceof FieldError) throw new HttpError(400, "invalid", e.message);
			throw e;
		}
		const stateOnly = changes.every(c => isStateField(c.field));
		// What the rule of the party does not allow stays out. The other changes of the same save still count.
		const rule = levelRule(doc, user);
		const held = [];
		changes = changes.filter(c => {
			const reason = heldBy(rule, doc, c.field, c.value);
			if (reason) held.push({field: c.field, kept: true, rule: reason, lost: c.value, value: c.field === "levels" ? doc.data.levels : doc.data.state?.xp ?? null});
			return !reason;
		});
		if (access !== "owner" && !stateOnly) throw new HttpError(403, "forbidden", "Only the owner can change this");
		if (typeof body.sender !== "string" || !SENDER_RE.test(body.sender)) throw new HttpError(400, "invalid", "invalid sender");
		const merged = mergeChanges(doc, changes, {now: Date.now(), sender: body.sender});
		merged.refused += held.length;
		merged.notices.push(...held);
		const known = body.version === doc.version && !merged.refused;
		const summary = body.summary && !held.length && (merged.taken.length || !changes.length) ? validateSummary(body.summary) : doc.summary;
		if (merged.taken.length) {
			const dataDoc = stateOnly ? {...doc.data, state: validateState(merged.data.state, doc.data)} : validateCharacter(merged.data);
			checkRuleset(doc, dataDoc);
			doc.data = dataDoc;
			doc.times = merged.times;
		}
		if (merged.taken.length || !sameValue(summary, doc.summary) || store.characters.unsaved?.has(doc.id)) {
			doc.summary = summary;
			doc.version++;
			doc.updatedAt = new Date().toISOString();
			const version = doc.version;
			const answer = {version, notices: merged.notices, summary, ...(known ? {} : {data: visibleData(doc, access)})};
			await store.characters.put(doc);
			publishCharacter(doc);
			return sendJson(ctx.res, 200, answer);
		}
		sendJson(ctx.res, 200, {version: doc.version, notices: merged.notices, summary: doc.summary, ...(known ? {} : {data: visibleData(doc, access)})});
	});

	// A save of the whole document or of the whole play state. The app does not use these two routes any more. They
	// stay for a tab that is open during an update of the server, and for scripts.
	router.add("PUT", "/api/characters/:id", async ctx => {
		const user = requireUser(ctx);
		limit(`charwrite:${user.id}`, 60, 60e3);
		getChar(ctx, ctx.params.id, "write"); // reject early
		const body = await readJson(ctx.req, CHAR_MAX_BYTES);
		const {doc} = getChar(ctx, ctx.params.id, "write");
		if (body.version !== doc.version) throw new HttpError(409, "conflict", "The character was changed elsewhere - reload to get the latest version");
		const dataDoc = validateCharacter(body.data);
		checkRuleset(doc, dataDoc);
		const rule = levelRule(doc, ctx.user);
		if (heldBy(rule, doc, "levels", dataDoc.levels)) throw new HttpError(403, "level_locked", "The DM of the party has not released this level");
		if (heldBy(rule, doc, "state.xp")) dataDoc.state = keepXp(dataDoc.state, doc);
		setData(doc, dataDoc);
		doc.summary = validateSummary(body.summary);
		doc.version++;
		doc.updatedAt = new Date().toISOString();
		await store.characters.put(doc);
		publishCharacter(doc);
		sendJson(ctx.res, 200, {character: {...charListItem(doc), data: doc.data}});
	});

	router.add("PATCH", "/api/characters/:id/state", async ctx => {
		const user = requireUser(ctx);
		limit(`charstate:${user.id}`, 240, 60e3);
		getChar(ctx, ctx.params.id, "state"); // reject early
		const body = await readJson(ctx.req, 64 * 1024);
		const {doc} = getChar(ctx, ctx.params.id, "state");
		// This old route does not know the experience points.
		setData(doc, {...doc.data, state: keepXp(validateState(body.state, doc.data), doc)});
		if (body.summary) doc.summary = validateSummary(body.summary);
		doc.version++;
		doc.updatedAt = new Date().toISOString();
		await store.characters.put(doc);
		publishCharacter(doc);
		sendJson(ctx.res, 200, {version: doc.version, state: doc.data.state});
	});

	/** Wait for all `saves`. When one of them failed, `repair` brings the other documents back in line with it. */
	const allSaved = async (saves, repair) => {
		const failed = (await Promise.allSettled(saves)).find(r => r.status === "rejected");
		if (!failed) return;
		await Promise.resolve(repair()).catch(() => {});
		throw failed.reason;
	};

	/** After a character is no member any more: without another one, its player is not in the party. The DM always is. */
	const afterMember = (party, userId) => {
		if (userId !== party.dmId && !party.members.some(m => m.userId === userId)) live.kick(party.id, userId);
	};

	// The character goes to the trash. `?final=1` deletes it at once, for a new one that the player discards.
	router.add("DELETE", "/api/characters/:id", async ctx => {
		const {doc} = getChar(ctx, ctx.params.id, "write");
		limit(`chardelete:${ctx.user.id}`, 120, 60e3);
		const party = doc.partyId ? store.parties.get(doc.partyId) : null;
		// No `await` before the character is gone from the list: a second request must not find it.
		const kept = ctx.url.searchParams.get("final") === "1" ? null : moveToTrash(store, "character", doc.ownerId, {...doc, partyId: null});
		const member = party?.members.find(m => m.characterId === doc.id);
		if (party) {
			party.members = party.members.filter(m => m !== member);
			endShares(party, doc.ownerId);
			afterMember(party, doc.ownerId);
		}
		await allSaved([store.characters.delete(doc.id, {after: kept}), party ? store.parties.put(party) : null], () => {
			// The character is there again, so its party has it again too.
			const now = member && store.characters.get(doc.id) && store.parties.get(party.id);
			if (!now || now.members.some(m => m.characterId === doc.id)) return null;
			now.members.push(member);
			return store.parties.put(now);
		});
		if (party) live.publish(party.id, "party", {reload: true});
		sendJson(ctx.res, 200, {ok: true});
	});

	router.add("POST", "/api/characters/:id/clone", async ctx => {
		const user = requireUser(ctx);
		const {doc} = getChar(ctx, ctx.params.id, "read");
		if (doc.ownerId !== user.id) throw new HttpError(403, "forbidden", "You can only clone your own characters");
		limit(`charwrite:${user.id}`, 60, 60e3);
		checkCharacterRoom(store, user.id);
		const now = new Date().toISOString();
		const copy = {id: newId(), ownerId: user.id, partyId: null, createdAt: now, updatedAt: now, version: 1, data: {...structuredClone(doc.data), name: `${doc.data.name} (copy)`.slice(0, 80)}, summary: doc.summary};
		await store.characters.put(copy);
		sendJson(ctx.res, 201, {character: charListItem(copy)});
	});

	// ============================================================================================
	// Parties

	const partyView = (party, role, user) => {
		const members = party.members.map(m => {
			const c = store.characters.get(m.characterId);
			return c ? {characterId: c.id, userId: m.userId, player: usernameOf(m.userId), name: c.data.name, summary: c.summary, state: c.data.state, ...lookOf(c.data), version: c.version, level: c.data.levels.length, granted: m.level ?? null} : null;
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
	const isLocked = leveling => Boolean(leveling) && leveling.mode !== "free";
	const checkedLeveling = input => {
		try {
			return parseLeveling(input);
		} catch (e) {
			if (e instanceof LevelingError) throw new HttpError(400, "invalid", e.message);
			throw e;
		}
	};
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

	router.add("GET", "/api/parties", async ctx => {
		const user = requireUser(ctx);
		const list = store.parties.all().filter(p => partyRole(p, user)).map(p => ({id: p.id, name: p.name, ruleset: p.ruleset, role: partyRole(p, user), dm: usernameOf(p.dmId), members: p.members.length, faces: p.members.slice(0, 8).map(m => store.characters.get(m.characterId)).filter(Boolean).map(c => ({characterId: c.id, name: c.data.name, summary: {classes: c.summary?.classes, species: c.summary?.species}, ...lookOf(c.data)}))}));
		sendJson(ctx.res, 200, {parties: list});
	});

	/** What a party has at its start, besides its name and its rules. */
	const emptyParty = user => ({dmId: user.id, inviteCode: inviteCode(), members: [], log: [], initiative: {...EMPTY_INITIATIVE, combatants: []}, createdAt: new Date().toISOString()});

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
		if (body.playersAddItems != null && typeof body.playersAddItems !== "boolean") throw new HttpError(400, "invalid", "playersAddItems must be true or false");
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
		const freed = party.members.map(m => store.characters.get(m.characterId)).filter(Boolean);
		for (const c of freed) c.partyId = null;
		live.publish(party.id, "party", {deleted: true});
		// A restored party has the same id. An open stream of a former member must not hear of it.
		for (const userId of new Set(party.members.map(m => m.userId))) live.kick(party.id, userId);
		// The invite, the keys of the players, the fight and the dice log do not go to the trash.
		const doc = Object.fromEntries(["id", "name", "ruleset", "sourcePolicy", "createdAt", ...PARTY_CONTENT].filter(k => party[k] !== undefined).map(k => [k, party[k]]));
		if (doc.sidekicks) doc.sidekicks = withoutPlayers(doc.sidekicks);
		const kept = moveToTrash(store, "party", party.dmId, doc);
		await allSaved([...freed.map(c => store.characters.put(c)), store.parties.delete(party.id, {after: kept})], () => {
			if (!store.parties.get(party.id)) return null;
			// The party is there again, so its characters belong to it again.
			return Promise.all(party.members.map(m => store.characters.get(m.characterId)).filter(c => c && !c.partyId).map(c => store.characters.put(Object.assign(c, {partyId: party.id}))));
		});
		sendJson(ctx.res, 200, {ok: true});
	});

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
		const {name, ruleset, sourcePolicy, variants} = partyOfCode((await readJson(ctx.req)).code);
		sendJson(ctx.res, 200, {party: {name, ruleset, sourcePolicy, variants: readVariants(variants)}});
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
		if (!party.members.some(m => m.characterId === doc.id)) party.members.push({userId: user.id, characterId: doc.id, joinedAt: new Date().toISOString(), ...(isLocked(party.leveling) ? {level: Math.max(1, doc.data.levels.length)} : {})});
		doc.partyId = party.id;
		await Promise.all([store.characters.put(doc), store.parties.put(party)]);
		live.publish(party.id, "party", {reload: true});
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
		await Promise.all([c ? store.characters.put(c) : null, store.parties.put(party)]);
		afterMember(party, member.userId);
		live.publish(party.id, "party", {reload: true});
		sendJson(ctx.res, 200, {ok: true});
	});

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

	router.add("GET", "/api/parties/:id/events", async ctx => {
		const {party} = getParty(ctx, ctx.params.id);
		live.subscribe(party.id, ctx.user.id, ctx.req, ctx.res, ctx.sessionKey);
	});

	// --- Dice log
	const visibleLog = (party, role, user) => party.log.filter(e => !e.secret || role === "dm" || e.userId === user.id);

	router.add("GET", "/api/parties/:id/log", async ctx => {
		const {party, role} = getParty(ctx, ctx.params.id);
		sendJson(ctx.res, 200, {log: visibleLog(party, role, ctx.user)});
	});

	router.add("POST", "/api/parties/:id/rolls", async ctx => {
		getParty(ctx, ctx.params.id); // reject early
		limit(`roll:${ctx.user.id}`, 60, 60e3);
		const body = await readJson(ctx.req, 200 * 1024); // a roll on a table comes with all its lines
		const {party, role} = getParty(ctx, ctx.params.id);
		let characterName = null;
		if (body.characterId) {
			const m = party.members.find(x => x.characterId === body.characterId && (x.userId === ctx.user.id || role === "dm"));
			if (!m) throw new HttpError(403, "forbidden", "Not your character");
			characterName = store.characters.get(m.characterId)?.data.name || null;
		}
		let result;
		try {
			result = rollDice(textOf(body.expression), {mode: ["advantage", "disadvantage"].includes(body.mode) ? body.mode : "normal"});
		} catch (e) {
			if (e instanceof DiceError) throw new HttpError(400, "bad_dice", e.message);
			throw e;
		}
		const entry = {
			id: newId(),
			at: new Date().toISOString(),
			userId: ctx.user.id,
			username: ctx.user.username,
			characterId: body.characterId || null,
			characterName: role === "dm" && body.asName ? strField(body.asName, 60, "asName") : characterName,
			label: strField(body.label, 80, "label"),
			text: lineText(body.lines, result.total),
			kind: ["attack", "damage", "check", "save", "initiative", "other"].includes(body.kind) ? body.kind : "other",
			secret: role === "dm" && body.secret === true,
			result,
		};
		party.log.push(entry);
		if (party.log.length > LOG_MAX) party.log = party.log.slice(-LOG_MAX);
		await store.parties.put(party);
		if (entry.secret) {
			// Secret rolls only go to the DM's streams.
			live.publishEach(party.id, "roll", c => (c.userId === party.dmId ? entry : undefined));
		} else live.publish(party.id, "roll", entry);
		sendJson(ctx.res, 201, {roll: entry});
	});

	// A secret roll goes to the players. It keeps its time and its place in the log.
	router.add("POST", "/api/parties/:id/rolls/:rollId/show", async ctx => {
		const {party} = getParty(ctx, ctx.params.id, {dm: true});
		limit(`rollshow:${ctx.user.id}`, 60, 60e3);
		const entry = party.log.find(e => e.id === ctx.params.rollId);
		if (!entry) throw new HttpError(404, "not_found", "This roll is no longer in the log");
		if (entry.secret) {
			entry.secret = false;
			await store.parties.put(party);
			live.publish(party.id, "roll", entry);
		}
		sendJson(ctx.res, 200, {roll: entry});
	});

	// --- Initiative
	const validateInitiative = (body, party) => {
		if (!body || typeof body !== "object" || !Array.isArray(body.combatants) || body.combatants.length > MAX_COMBATANTS) throw new HttpError(400, "invalid", "Invalid initiative state");
		const out = {round: Math.max(1, Math.min(999, Math.trunc(Number(body.round) || 1))), turn: 0, started: isRunning(body), version: (party.initiative?.version || 0) + 1, combatants: [], waiting: [], removed: [], usedNames: []};
		const number = (value, min, max) => (value == null || value === "" ? null : Math.max(min, Math.min(max, Math.trunc(Number(value) || 0))));
		const characters = new Set();
		const read = (c, later = false) => {
			if (!c || typeof c !== "object") return null;
			const kind = c.kind === "pc" ? "pc" : "npc";
			const item = {
				id: isId(c.id) ? c.id : newId(),
				kind,
				name: strField(c.name, 80, "name", {required: true}),
				init: readInit(c.init),
				initBonus: Math.max(-20, Math.min(30, Math.trunc(Number(c.initBonus) || 0))),
				// A character of the app has its conditions on the sheet only.
				conditions: Array.isArray(c.conditions) && c.characterId == null ? [...new Set(c.conditions.slice(0, LIMITS.conditions).map(x => strField(x, LIMITS.key, "condition", {required: true})))] : [],
				hidden: c.hidden === true,
				note: strField(c.note, 200, "note"),
			};
			// Combatants of one group share one initiative.
			if (isId(c.group)) item.group = c.group;
			if (kind === "pc") {
				// A player without a character in the app has only a name.
				if (c.characterId != null) {
					if (characters.has(c.characterId) || !party.members.some(m => m.characterId === c.characterId)) return null;
					characters.add(c.characterId);
					item.characterId = c.characterId;
				}
			} else {
				item.hpMax = number(c.hpMax, 0, 99999);
				item.hp = item.hpMax == null ? null : number(c.hp ?? c.hpMax, -999, 99999);
				item.ac = number(c.ac, 0, 99);
				item.monsterKey = strField(c.monsterKey, 200, "monsterKey");
				if (isId(c.npcId)) item.npcId = c.npcId; // only for the DM, as the key
				// A sidekick that travels with the party is in the list once. Its values come from its card (initiative-view.js).
				if (!later && c.sidekick === true && sidekicks.find(party, item.npcId)) {
					if (characters.has(item.npcId)) return null;
					characters.add(item.npcId);
					item.sidekick = true;
				}
				if (c.playersName) item.playersName = strField(c.playersName, 80, "playersName");
				if (c.playersName && c.revealed === true) item.revealed = true;
				item.token = c.token && IMAGE_PATH_RE.test(String(c.token)) ? String(c.token) : null;
			}
			return item;
		};
		// The page of the DM can still have a character that left the party. Its turn is an index of that list.
		const places = body.combatants.map(c => read(c));
		out.combatants = places.filter(Boolean);
		out.turn = turnWithout(places, body.turn);
		const present = new Set(out.combatants.map(c => c.id));
		for (const c of Array.isArray(body.waiting) ? body.waiting.slice(0, MAX_COMBATANTS) : []) {
			const item = c?.kind === "pc" ? null : read(c, true);
			if (item && !present.has(item.id)) out.waiting.push({...item, arrives: number(c.arrives, 1, 999) ?? 1, ...(c.told === true ? {told: true} : {})});
		}
		// Only a running fight has removed monsters.
		for (const c of out.started && Array.isArray(body.removed) ? body.removed.slice(-MAX_REMOVED) : []) {
			if (c && typeof c === "object" && isId(c.id) && !present.has(c.id)) out.removed.push({id: c.id, name: strField(c.name, 80, "name", {required: true}), hidden: Boolean(c.hidden), defeated: Boolean(c.defeated)});
		}
		if (Array.isArray(body.usedNames)) out.usedNames = [...new Set(body.usedNames.slice(-MAX_USED_NAMES).map(x => strField(x, 80, "name", {required: true})))];
		return out;
	};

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

	// ============================================================================================
	// Homebrew

	router.add("GET", "/api/homebrew", async ctx => {
		const user = requireUser(ctx);
		const mayRead = b => user.role === "admin" || b.uploadedBy === user.id;
		sendJson(ctx.res, 200, {homebrew: store.homebrew.all().map(b => ({
			id: b.id, name: b.name, uploadedBy: usernameOf(b.uploadedBy), uploadedAt: b.uploadedAt, count: b.count, sources: b.sources,
			findings: data.brewFindings(b).total, mine: b.uploadedBy === ctx.user.id, verified: Boolean(b.verified), disabled: Boolean(b.disabled), quarantined: b.quarantined ? {at: b.quarantined.at, reason: mayRead(b) ? b.quarantined.reason : ""} : null,
		}))});
	});

	// What the data check found in one file. The names can come from blocked content, so not everybody gets them.
	router.add("GET", "/api/homebrew/:id/findings", async ctx => {
		const user = requireUser(ctx);
		const brew = store.homebrew.get(ctx.params.id);
		if (!brew) throw new HttpError(404, "not_found", "Homebrew file not found");
		if (brew.uploadedBy !== user.id && user.role !== "admin") throw new HttpError(403, "forbidden", "Only the uploader or an admin can see this");
		sendJson(ctx.res, 200, data.brewFindings(brew));
	});

	router.add("POST", "/api/homebrew", async ctx => {
		const user = requireUser(ctx);
		if (settings().homebrewUploads !== "users" && user.role !== "admin") throw new HttpError(403, "forbidden", "Only admins can upload homebrew on this server");
		// The homebrew browser loads a file together with the files it needs, and an admin can load all partner
		// content at once. Admins get room for as many uploads as the server keeps files.
		limit(`brew:${user.id}`, user.role === "admin" ? 120 : 10, 60 * 60e3);
		const body = await readJson(ctx.req, cfg.maxHomebrewMb * 1024 * 1024 * 1.1 + 4096);
		if (typeof body.json !== "string") throw new HttpError(400, "invalid", "Expected the homebrew file content");
		try {
			const doc = await data.addHomebrew({text: body.json, name: strField(body.name, 120, "name"), userId: user.id});
			console.log(`[audit] homebrew ${quoted(doc.name)} uploaded by "${user.username}"`);
			sendJson(ctx.res, 201, {homebrew: {id: doc.id, name: doc.name, count: doc.count, sources: doc.sources}});
		} catch (e) {
			if (e instanceof DataError) {
				// The reason helps when a file of many is refused. The name comes from the upload, so it goes in quotes.
				console.log(`[homebrew] refused ${quoted(textOf(body.name).slice(0, 120))}: ${quoted(e.message.slice(0, 200))}`);
				throw new HttpError(400, "invalid_homebrew", e.message);
			}
			throw e;
		}
	});

	// Global content policy (admin): blocked or allowed sources and single blocked entries.
	router.add("GET", "/api/admin/content", async ctx => {
		requireAdmin(ctx);
		const p = store.settings.data.contentPolicy || {};
		sendJson(ctx.res, 200, {
			policy: {mode: p.mode === "whitelist" ? "whitelist" : "blacklist", sources: p.sources || [], entities: p.entities || []},
			sources: (data.compendium?.sources || []).map(src => ({id: src.id, name: src.name, group: src.group, edition: src.edition, published: src.published, blocked: Boolean(src.blocked), count: Object.values(src.counts || {}).reduce((a, b) => a + b, 0)})),
		});
	});

	router.add("PUT", "/api/admin/content", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`adminwrite:${admin.id}`, 60, 60e3);
		const body = await readJson(ctx.req, 512 * 1024);
		const mode = body.mode === "whitelist" ? "whitelist" : body.mode === "blacklist" ? "blacklist" : null;
		if (!mode) throw new HttpError(400, "invalid", "mode must be blacklist or whitelist");
		if (!Array.isArray(body.sources) || body.sources.length > 2000) throw new HttpError(400, "invalid", "sources must be a list");
		if (!Array.isArray(body.entities) || body.entities.length > 5000) throw new HttpError(400, "invalid", "entities must be a list");
		const kinds = new Set(["class", "subclass", "race", "background", "feat", "optionalfeature", "spell", "item", "baseitem", "monster"]);
		const sourceId = x => {
			const v = strField(x, 80, "source", {required: true});
			if (!SOURCE_ID_RE.test(v)) throw new HttpError(400, "invalid", "Invalid source id");
			return v;
		};
		const sources = [...new Set(body.sources.map(sourceId))];
		const entities = body.entities.map(e => {
			if (!e || !kinds.has(e.kind)) throw new HttpError(400, "invalid", "unknown entity kind");
			const name = strField(e.name, 200, "name", {required: true});
			if (CONTROL_CHARS_RE.test(name)) throw new HttpError(400, "invalid", "Invalid entry name");
			return {kind: e.kind, name, source: sourceId(e.source)};
		});
		store.settings.data.contentPolicy = {mode, sources, entities};
		await store.settings.save();
		console.log(`[audit] content policy changed by "${ctx.user.username}" (${mode}, ${sources.length} sources, ${entities.length} entries)`);
		data.rebuild();
		sendJson(ctx.res, 202, {ok: true});
	});

	router.add("POST", "/api/homebrew/:id/release", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`brewchange:${admin.id}`, 120, 60e3);
		const brew = await data.releaseHomebrew(ctx.params.id);
		if (!brew) throw new HttpError(404, "not_found", "Not found");
		console.log(`[audit] homebrew ${quoted(brew.name)} released from quarantine by "${ctx.user.username}"`);
		sendJson(ctx.res, 200, {ok: true});
	});

	/** The uploader and admins may switch and remove a file. The single and the bulk routes share this rule. */
	const mayManageBrew = (user, brew) => brew.uploadedBy === user.id || user.role === "admin";

	// Several files in one step: delete them, switch them off or switch them on. Every file passes the same
	// check as in the single routes. A file that fails does not stop the others. The data builds once.
	router.add("POST", "/api/homebrew/bulk", async ctx => {
		const user = requireUser(ctx);
		limit(`brewbulk:${user.id}`, 30, 60e3);
		const body = await readJson(ctx.req, 16 * 1024);
		if (!BREW_ACTIONS.has(body?.action)) throw new HttpError(400, "invalid", "action must be delete, disable or enable");
		if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > HOMEBREW_MAX_FILES) throw new HttpError(400, "invalid", `ids must be a list of 1 to ${HOMEBREW_MAX_FILES} files`);
		if (!body.ids.every(isId)) throw new HttpError(400, "invalid", "Invalid file id");
		// No `await` between this check and the change: the store changes its memory first.
		const allowed = [];
		const failed = new Map();
		const wanted = [...new Set(body.ids)];
		for (const id of wanted) {
			const brew = store.homebrew.get(id);
			if (!brew) failed.set(id, {id, name: null, reason: "not_found"});
			else if (!mayManageBrew(user, brew)) failed.set(id, {id, name: brew.name, reason: "forbidden"});
			else allowed.push(brew);
		}
		for (const {brew, changed, error} of await data.changeHomebrew(allowed, body.action)) {
			if (error) {
				console.error(`[homebrew] could not change ${quoted(brew.name)}: ${oneLine(error.message)}`);
				failed.set(brew.id, {id: brew.id, name: brew.name, reason: "failed"});
			} else if (changed) console.log(`[audit] homebrew ${quoted(brew.name)} ${BREW_ACTIONS.get(body.action)} by "${user.username}"`);
		}
		// Both lists keep the order of the request.
		sendJson(ctx.res, 200, {done: wanted.filter(id => !failed.has(id)), failed: wanted.filter(id => failed.has(id)).map(id => failed.get(id))});
	});

	// Switch a file off or on. The uploader and admins may do this, like removing it.
	router.add("PUT", "/api/homebrew/:id", async ctx => {
		const user = requireUser(ctx);
		limit(`brewchange:${user.id}`, 120, 60e3);
		const brew = store.homebrew.get(ctx.params.id);
		if (!brew) throw new HttpError(404, "not_found", "Not found");
		if (!mayManageBrew(user, brew)) throw new HttpError(403, "forbidden", "Only the uploader or an admin can switch this");
		const body = await readJson(ctx.req, 1024);
		if (typeof body.enabled !== "boolean") throw new HttpError(400, "invalid", "enabled must be true or false");
		await data.setHomebrewEnabled(brew.id, body.enabled);
		console.log(`[audit] homebrew ${quoted(brew.name)} switched ${body.enabled ? "on" : "off"} by "${user.username}"`);
		sendJson(ctx.res, 200, {ok: true, enabled: body.enabled});
	});

	router.add("DELETE", "/api/homebrew/:id", async ctx => {
		const user = requireUser(ctx);
		limit(`brewchange:${user.id}`, 120, 60e3);
		const brew = store.homebrew.get(ctx.params.id);
		if (!brew) throw new HttpError(404, "not_found", "Not found");
		if (!mayManageBrew(user, brew)) throw new HttpError(403, "forbidden", "Only the uploader or an admin can remove this");
		await data.removeHomebrew(brew.id);
		console.log(`[audit] homebrew ${quoted(brew.name)} removed by "${user.username}"`);
		sendJson(ctx.res, 200, {ok: true});
	});

	registerNotes(router, {store, live, getParty, limit});
	registerClocks(router, {store, live, getParty, limit});
	registerRollTables(router, deps, {requireUser, limit});
	// Party treasury (server/treasury.js)
	registerTreasury(router, deps, {requireUser, getParty, limit, publishCharacter, setData});
	registerLoot(router, deps, {requireUser, getParty, limit});
	registerEncounters(router, deps, {requireUser, getParty, limit});
	const follow = registerSidekicks(router, deps, {getParty, limit, sidekicks});
	registerNpcs(router, deps, {requireUser, limit, follow});
	registerBackupApi(router, deps);
	registerTrash(router, deps, {requireUser, limit, kinds: new Map([
		["character", {
			list: "characters",
			row: ({data, summary}) => ({name: data.name, ruleset: data.ruleset, summary: summary || null}),
			restore: async (ctx, old, done) => {
				checkCharacterRoom(store, ctx.user.id);
				// A backup can have brought the same character back in the meantime. Then this one is a second one.
				const doc = {...old, id: store.characters.get(old.id) ? newId() : old.id, version: old.version + 1};
				await done(store.characters.put(doc));
				sendJson(ctx.res, 200, {character: charListItem(doc)});
			},
		}],
		["party", {
			list: "parties",
			row: ({name, ruleset}) => ({name, ruleset}),
			restore: async (ctx, old, done) => {
				const taken = store.parties.get(old.id) || deps.awayParty?.(old.id);
				const party = {...emptyParty(ctx.user), ...old, id: taken ? newId() : old.id};
				await done(store.parties.put(party));
				sendJson(ctx.res, 200, {party: partyView(party, "dm", ctx.user)});
			},
		}],
	])});

	// Validation errors from shared/character.js map to 400.
	return {
		mapError (e) {
			if (e instanceof ValidationError) return new HttpError(400, "validation", e.message);
			return e;
		},
	};
}

export async function readSetupToken (storageDir) {
	const file = path.join(storageDir, "setup-token.txt");
	try {
		return (await fs.readFile(file, "utf8")).trim();
	} catch {
		const token = randomToken(18);
		await fs.writeFile(file, `${token}\n`, {mode: 0o600});
		return token;
	}
}
