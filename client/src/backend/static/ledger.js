// The Ledger without a server: the API of the server (server/api.js) runs in this browser, with documents in the
// database of the browser. So both editions have the same rules, checks and routes. This file has no browser code, so
// tests can run it with a database in memory.
import {followNpc, sidekicksIn} from "../../../../server/sidekicks.js";
import {registerApi} from "../../../../server/api.js";
import {MAX_CHARACTERS, checkCharacterRoom} from "../../../../server/character-limit.js";
import {HttpError, RateLimiter, Router} from "../../../../server/http.js";
import {DataService} from "../../../../server/datasvc.js";
import {readFight} from "../../../../server/initiative-state.js";
import {isId} from "../../../../server/store.js";
import {PARTY_CONTENT, dmDocs, inviteCode, partyContent, partyRules} from "../../../../server/backup-party.js";
import {characterEvent, validateCharacter, validateSummary} from "../../../../shared/character.js";
import {cleanLine} from "../../../../shared/text-rules.js";
import {withoutPrivate} from "../../../../shared/character-fields.js";
import {EMPTY_INITIATIVE, linkCharacter, withoutCharacters} from "../../../../shared/initiative.js";
import {newTreasury} from "../../../../shared/treasury.js";
import {withoutPlayers} from "../../../../shared/npc/sidekick-share.js";
import {DM_DOCS} from "../../../../shared/dm-docs.js";
import {ApiError} from "../../lib/api-error.js";
import {addCounts} from "./counts.js";
import {LOCAL_USER} from "./db.js";
import {sha256} from "./sha256.js";
import {withWaiting} from "./waiting.js";

export const MAX_PARTIES = 100;
const MAX_CHARACTER_BYTES = 1.5 * 1024 * 1024;
const PROFILE = "profile0";
/** The parts of a party that its route changes, because it checks them and tells the players. */
const BY_ROUTE = new Set(["playersAddItems", "leveling", "variants"]);
const ROUTES_RE = /^\/api\/(data|characters|parties|trash|npcs|roll-tables)(\/|$)/;
/** A list names an uploaded picture by the start of its hash. The pages get the picture itself from `pictures`. */
export const MARK_LENGTH = 32;

export const cleanName = (name, dflt) => cleanLine(String(name ?? "")).trim().slice(0, 40) || dflt;

/** The data service without its loader. `compendium` comes from the data build in the worker. */
class BrowserData extends DataService {
	constructor (store) {
		super({store, cfg: {}});
		this.status = {state: "ready", error: null};
		this.loader = null;
	}
}

export class Ledger {
	/** `compendium()` gives the result of the data build with the bestiary. It runs when a request needs it. */
	constructor ({store, live, compendium, siteUrl, now = Date.now}) {
		Object.assign(this, {store, live, compendium, siteUrl, now});
		this.pictures = new Map(); // mark -> data URL
		this.marks = new Map(); // character id -> {text, mark}
		this.data = new BrowserData(store.forApi());
		const auth = {users: [], findUser: id => this.#findUser(id), publicUser: u => u};
		this.router = new Router();
		this.api = registerApi(this.router, {
			cfg: {registration: "closed", fivetoolsPublicUrl: siteUrl, storageDir: ""}, store: store.forApi(), auth, data: this.data, live, images: null,
			limiter: new RateLimiter(), awayParty: id => this.#awayParty(id),
		});
	}

	/** The rules of a party at the table of somebody else, so that a character here also follows them without the table. */
	#awayParty (id) {
		const table = this.store.tables.get(id);
		if (!table) return null;
		const party = withWaiting(table, table.party, characterId => this.store.characters.get(characterId), this.name);
		const members = party.members.map(m => ({characterId: m.characterId, level: m.granted ?? undefined}));
		return {ruleset: party.ruleset, leveling: party.leveling, dmId: null, members};
	}

	/** The user of this browser is the only one who can make parties, so the shop is open as for an admin. */
	get me () {
		return {id: LOCAL_USER, username: this.name, role: "admin"};
	}

	get name () {
		return this.store.settings.get(PROFILE)?.name || "Player";
	}

	get hasName () {
		return Boolean(this.store.settings.get(PROFILE)?.name);
	}

	#findUser (id) {
		if (id === LOCAL_USER) return this.me;
		for (const party of this.store.parties.all()) {
			const player = party.players?.find(p => p.id === id);
			if (player) return {id, username: player.name, role: "user"};
		}
		return null;
	}

	/** One request as its own step. `user()` gives the user when the step runs, or throws. */
	async request (user, method, path, body) {
		if (path.startsWith("/api/data/")) {
			this.data.compendium ||= await this.compendium();
			// The rules data is large, and no other tab can change it.
			return this.#errors(() => this.handle(user(), method, path, body));
		}
		return this.step(() => this.handle(user(), method, path, body));
	}

	/** Runs `fn` as one step, with the errors of the API. */
	step (fn) {
		return this.#errors(() => this.store.run(async () => {
			const result = await fn();
			await this.#tidy();
			return result;
		}));
	}

	async #errors (run) {
		try {
			return await run();
		} catch (e0) {
			const e = this.api.mapError(e0);
			if (e instanceof ApiError) throw e;
			if (e instanceof HttpError) throw new ApiError(e.status, e.code, e.message);
			// For example a full disk. The save queue tries again after a status from 500.
			console.error(e);
			throw new ApiError(507, "storage", `The browser could not store or read the data: ${e.message}`);
		}
	}

	/** One request inside a step that runs already. */
	async handle (user, method, path, body) {
		const url = new URL(path, "http://local.invalid");
		const match = this.router.match(method, url.pathname);
		// Accounts, settings and uploads need the server, and live events do not come over a stream here (live.js).
		const known = match && !match.methodNotAllowed && ROUTES_RE.test(url.pathname) && !url.pathname.endsWith("/events");
		if (!known) throw new HttpError(404, "not_found", "Not found");
		const picture = method === "GET" && /^\/api\/characters\/([^/]+)\/portrait$/.exec(url.pathname);
		if (picture) {
			await this.handle(user, "GET", `/api/characters/${picture[1]}`); // the access check
			return {portrait: this.store.characters.get(picture[1]).data.portrait || null};
		}
		const text = body === undefined ? "" : JSON.stringify(body);
		const req = {
			text,
			headers: {"content-type": "application/json", "if-none-match": "none"},
			async *[Symbol.asyncIterator] () {
				yield new TextEncoder().encode(text);
			},
		};
		let answer = "null";
		const res = {writeHead: () => {}, end: out => (answer = out)};
		await match.route.handler({req, res, url, params: match.params, user, sessionKey: null, ip: user.id});
		return path.startsWith("/api/data/") ? JSON.parse(answer) : this.#parse(answer);
	}

	/** A copy of an answer or an event, with the marks of the uploaded pictures. */
	copy (value) {
		return this.#parse(JSON.stringify(value));
	}

	#parse (text) {
		const mark = id => this.#mark(id);
		return JSON.parse(text, function (key, value) {
			if (key === "portrait" && value === true) {
				const id = this.characterId || this.id;
				return id ? mark(id) : value;
			}
			return key === "look" && value?.portrait === true ? {...value, portrait: mark(this.id)} : value;
		});
	}

	#mark (id) {
		const text = this.store.characters.get(id)?.data.portrait;
		if (!text) return false;
		let known = this.marks.get(id);
		if (known?.text !== text) {
			const old = known?.mark;
			known = {text, mark: sha256(text).slice(0, MARK_LENGTH)};
			this.marks.set(id, known);
			if (old && ![...this.marks.values()].some(m => m.mark === old)) this.pictures.delete(old);
			this.pictures.set(known.mark, text);
		}
		return known.mark;
	}

	/** A player keeps the character in the own browser. Its copy here goes when the character leaves the party. */
	async #tidy () {
		if (!this.store.parties.changed.size && !this.store.characters.changed.size) return;
		for (const party of this.store.parties.all()) {
			const stay = (party.players || []).filter(p => party.members.some(m => m.userId === p.id));
			if (stay.length < (party.players || []).length) await this.store.parties.put(Object.assign(party, {players: stay}));
		}
		for (const doc of this.store.characters.all()) {
			if (doc.ownerId !== LOCAL_USER && !this.store.parties.get(doc.partyId)) await this.store.characters.delete(doc.id);
		}
	}

	/** Every user of a party: the DM and the players. */
	usersOf (partyId) {
		const party = this.store.parties.get(partyId);
		// A party of somebody else is not in this store. Its pages here still get the events.
		return party ? [...new Set([party.dmId, ...party.members.map(m => m.userId), ...(party.players || []).map(p => p.id)])] : [LOCAL_USER];
	}

	setName (name) {
		return this.step(() => this.store.settings.put({id: PROFILE, name: cleanName(name, "Player")}));
	}

	// ----------------------------------------------------------------------------------------------
	// Players at the table

	/**
	 * Take a character of a player into a party. `player` is {id, key, name}. The character stays the property of the
	 * player: this copy is what the DM and the others see. The journal and the plan are private and never come here.
	 */
	async admit (party, player, character) {
		const {id, data, summary} = character || {};
		if (!isId(id)) throw new HttpError(400, "invalid", "Invalid character");
		const have = this.store.characters.get(id);
		if (have && have.ownerId !== player.id) {
			throw new HttpError(409, "conflict",
				"This character is already in a party of this DM, from another browser or an earlier visit. The DM has to remove it there first.");
		}
		const checked = {...withoutPrivate(validateCharacter(withoutPrivate(data || {}))), journal: []};
		if (JSON.stringify(checked).length > MAX_CHARACTER_BYTES) throw new HttpError(413, "too_large", "The character is too large");
		const at = new Date(this.now()).toISOString();
		await this.store.characters.put({
			id, ownerId: player.id, partyId: have?.partyId || null, createdAt: have?.createdAt || at, updatedAt: at, version: (have?.version || 0) + 1,
			data: checked, summary: validateSummary(summary),
		});
		// The name can be new.
		party.players = [...(party.players || []).filter(p => p.id !== player.id), player];
		// The route of the server checks the rules version and the number of characters.
		const user = {id: player.id, username: player.name, role: "user"};
		const res = await this.handle(user, "POST", "/api/parties/join", {code: party.inviteCode, characterId: id});
		return {party: res.party, version: this.store.characters.get(id).version};
	}

	/** The save of a player for the copy at the table. The coins and quantities of both sides add up (counts.js). */
	async saveCopy (user, id, body) {
		const copy = this.store.characters.get(id);
		const path = `/api/characters/${id}`;
		let sum = null;
		try {
			if (copy?.ownerId === user.id) sum = addCounts(copy.data, body, copy.synced);
		} catch { /* the API says what is wrong */ }
		if (!sum) return this.handle(user, "PATCH", path, body);
		// With another version, the answer has the whole character.
		const answer = await this.handle(user, "PATCH", path, {...body, changes: sum.changes, version: sum.moved ? -1 : body.version});
		if (sum.changes.length) await this.store.characters.put({...this.store.characters.get(id), synced: sum.synced});
		return answer;
	}

	// ----------------------------------------------------------------------------------------------
	// Backup

	/** The own documents of one kind for a backup. */
	#ownDocs (key) {
		return this.store[key].all().filter(x => x.ownerId === LOCAL_USER)
			.map(({id, createdAt, updatedAt, data}) => ({id, createdAt, updatedAt, data}));
	}

	#sidekicks () {
		return sidekicksIn({store: this.store, live: this.live});
	}

	/**
	 * The own characters, the parties of this DM, and what belongs to the DM and to no party. The keys of the players, the secret of the invite link and the
	 * characters of the players stay out: whoever has the file could else take the place of a player.
	 */
	backup () {
		return this.step(() => ({
			app: "adventurers-ledger", kind: "backup",
			characters: this.store.characters.all().filter(c => c.ownerId === LOCAL_USER)
				.map(({id, createdAt, updatedAt, data, summary}) => ({id, createdAt, updatedAt, data, summary})),
			parties: this.store.parties.all().map(p => ({
				id: p.id, createdAt: p.createdAt, updatedAt: p.updatedAt || p.createdAt, name: p.name, ruleset: p.ruleset, sourcePolicy: p.sourcePolicy,
				...Object.fromEntries(PARTY_CONTENT.filter(k => p[k] !== undefined).map(k => [k, k === "sidekicks" ? withoutPlayers(p[k]) : p[k]])),
				initiative: withoutCharacters(this.#sidekicks().initiative.current(p)),
			})),
			...Object.fromEntries(DM_DOCS.map(({key}) => [key, this.#ownDocs(key)])),
		}));
	}

	/** One character of a backup file, checked. `state` says what a restore does with it: "added", "updated" or "kept". */
	#characterOfFile (c) {
		if (!isId(c?.id) || Number.isNaN(Date.parse(c.updatedAt))) throw new HttpError(400, "invalid", "The backup file is damaged");
		const updatedAt = new Date(c.updatedAt).toISOString();
		const old = this.store.characters.get(c.id);
		// The copy of a character of a player is not an own character, and nobody may replace it with a file.
		if (old && old.ownerId !== LOCAL_USER) throw new HttpError(400, "invalid", "The backup file has a character that belongs to a player of your party");
		const doc = {
			id: c.id, ownerId: LOCAL_USER, partyId: old?.partyId || null,
			createdAt: Number.isNaN(Date.parse(c.createdAt)) ? updatedAt : new Date(c.createdAt).toISOString(), updatedAt,
			// An open tab knows the old version. The next number makes it load the document again.
			version: (old?.version || 0) + 1, data: validateCharacter(c.data), summary: validateSummary(c.summary),
		};
		return {doc, old, state: !old ? "added" : old.updatedAt >= updatedAt ? "kept" : "updated"};
	}

	/** One party of a backup file, checked, with the same `state`. */
	#partyOfFile (p, what) {
		if (!isId(p?.id) || Number.isNaN(Date.parse(p.updatedAt)) || Number.isNaN(Date.parse(p.createdAt))) {
			throw new HttpError(400, "invalid", "The backup file is damaged");
		}
		const updatedAt = new Date(p.updatedAt).toISOString();
		const old = this.store.parties.get(p.id);
		const here = old ? old.updatedAt || old.createdAt : null;
		// This browser is a player in the party `tables`, so the party of the file cannot also be here.
		const state = this.store.tables.get(p.id) || here >= updatedAt ? "kept" : old ? "updated" : "added";
		// A file from before has no fight. A character of a player is not in a file, so a file cannot name one.
		const fight = p.initiative === undefined ? null : withoutCharacters(readFight(p.initiative, what));
		return {rules: partyRules(p, what), content: partyContent(p, what), fight, createdAt: new Date(p.createdAt).toISOString(), updatedAt, old, here, state};
	}

	/**
	 * What `restore` would do with a file: for each list of it, the entries that are new or newer, each with its place `at`
	 * in the list. `damaged` and `noRoom` count the ones that a restore cannot take. A list with one id twice gives the newest.
	 */
	previewRestore (file) {
		return this.step(() => {
			const {characters, parties} = this.store;
			const own = characters.all().filter(c => c.ownerId === LOCAL_USER);
			const kinds = {
				characters: {max: MAX_CHARACTERS, have: own.length, read: c => {
					const {doc, old, state} = this.#characterOfFile(c);
					return {name: doc.data.name, updatedAt: doc.updatedAt, here: old?.updatedAt, state};
				}},
				parties: {max: MAX_PARTIES, have: parties.all().length, read: p => {
					const {rules, updatedAt, here, state} = this.#partyOfFile(p, "Party");
					return {name: rules.name, updatedAt, here, state};
				}},
				...Object.fromEntries(DM_DOCS.map(kind => [kind.key, {max: kind.max, have: this.store[kind.key].all().length, read: raw => {
					const [doc] = dmDocs(kind, [raw]);
					const updatedAt = new Date(doc.updatedAt).toISOString();
					const here = this.store[kind.key].get(doc.id)?.updatedAt;
					return {name: doc.data.name, updatedAt, here, state: here >= updatedAt ? "kept" : "new"};
				}}])),
			};
			const result = {damaged: 0, noRoom: 0};
			for (const [key, {max, have, read}] of Object.entries(kinds)) {
				const list = file?.[key] ?? [];
				const found = new Map();
				if (!Array.isArray(list)) result.damaged++;
				else for (const [at, raw] of list.entries()) {
					// The character of a player at the table. It belongs to the browser of the player.
					if (key === "characters" && isId(raw?.id) && (characters.get(raw.id)?.ownerId ?? LOCAL_USER) !== LOCAL_USER) continue;
					try {
						const {name, updatedAt, here, state} = read(raw);
						if (state !== "kept" && !(found.get(raw.id)?.updatedAt >= updatedAt)) {
							found.set(raw.id, {id: raw.id, at, name, updatedAt, here: here || null});
						}
					} catch {
						result.damaged++;
					}
				}
				const all = [...found.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
				let room = max - have;
				result[key] = all.filter(x => x.here || room-- > 0);
				result.noRoom += all.length - result[key].length;
			}
			return result;
		});
	}

	/** Load a backup file. What is here already stays, unless the character or the party in the file is newer. */
	restore (file) {
		return this.step(async () => {
			const bad = message => new HttpError(400, "invalid", message);
			const backup = file?.app === "adventurers-ledger" && file.kind === "backup" && Array.isArray(file.characters);
			if (!backup) throw bad("This is not a backup file of this app");
			const result = {added: 0, updated: 0, kept: 0};
			for (const c of file.characters) {
				const {doc, state} = this.#characterOfFile(c);
				result[state]++;
				if (state !== "kept") {
					await this.store.characters.put(doc);
					// The party gets it like any other save.
					if (doc.partyId) this.live.publish(doc.partyId, "character", characterEvent(doc));
				}
			}
			checkCharacterRoom(this.store, LOCAL_USER, 0);
			for (const kind of DM_DOCS) {
				if (file[kind.key] !== undefined && file[kind.key]?.length !== 0) result[kind.key] = await this.#restoreDmDocs(kind, file[kind.key]);
			}
			// A file from before 0.4.0 has no parties.
			return file.parties === undefined || file.parties?.length === 0 ? result : {...result, parties: await this.#restoreParties(file.parties, bad)};
		});
	}

	/** What belongs to a DM and to no party (shared/dm-docs.js). A file from before such a kind has no list of it. */
	async #restoreDmDocs (kind, list) {
		const docs = this.store[kind.key];
		const result = {added: 0, updated: 0, kept: 0};
		const found = dmDocs(kind, list);
		const added = found.filter(x => !docs.get(x.id)).length;
		if (docs.all().length + added > kind.max) throw new HttpError(400, "too_many", `${kind.word} limit reached (${kind.max})`);
		const follow = kind.key === "npcs" ? followNpc(this.store, this.#sidekicks()) : null;
		for (const {id, data, ...times} of found) {
			const [createdAt, updatedAt] = [times.createdAt, times.updatedAt].map(x => new Date(x).toISOString());
			const old = docs.get(id);
			if (old && old.updatedAt >= updatedAt) {
				result.kept++;
				continue;
			}
			result[old ? "updated" : "added"]++;
			// The next version, so that an open form does not overwrite it.
			const tell = follow?.({ownerId: LOCAL_USER, id});
			await docs.put({id, ownerId: LOCAL_USER, version: (old?.version || 0) + 1, createdAt, updatedAt, data});
			await tell?.();
		}
		// The pages of the parties show the sidekicks, which are NPCs.
		if (kind.key === "npcs" && result.added + result.updated) for (const p of this.store.parties.all()) this.live.publish(p.id, "party", {reload: true});
		return result;
	}

	/** The fight of a file for a party that is here: with its members, and newer than the list of an open page. */
	#fightHere (fight, {members, initiative}) {
		const names = members.map(({characterId}) => ({characterId, name: this.store.characters.get(characterId)?.data.name}));
		const version = Math.max(fight.version || 0, initiative.version || 0) + 1;
		return {...names.reduce(linkCharacter, fight), version};
	}

	async #restoreParties (list, bad) {
		if (!Array.isArray(list) || list.length > MAX_PARTIES) throw bad("The backup file is damaged");
		const {parties} = this.store;
		const result = {added: 0, updated: 0, kept: 0};
		for (const [i, p] of list.entries()) {
			const {rules, content, fight, createdAt, updatedAt, old, state} = this.#partyOfFile(p, `Party #${i + 1}`);
			result[state]++;
			if (state === "updated") {
				// The route checks the change and tells the players. The members and their keys stay, and with members also the
				// rules version.
				const {name, sourcePolicy, ruleset} = rules;
				await this.handle(this.me, "PUT", `/api/parties/${p.id}`, {
					name, sourcePolicy, ...(old.members.length ? {} : {ruleset}), playersAddItems: content.playersAddItems !== false,
					leveling: content.leveling ?? null, variants: content.variants ?? null,
				});
				for (const k of PARTY_CONTENT.filter(k => !BY_ROUTE.has(k) && k !== "treasury")) {
					if (content[k]) old[k] = content[k];
					else delete old[k];
				}
				// An open page takes only a newer treasury.
				const treasury = content.treasury || newTreasury();
				old.treasury = {...treasury, version: Math.max(old.treasury?.version || 0, treasury.version) + 1};
				if (fight) old.initiative = this.#fightHere(fight, old);
				await parties.put(old, {updatedAt});
				if (fight) this.#sidekicks().publishInitiative(old);
			} else if (state === "added") {
				await parties.put({
					id: p.id, ...rules, dmId: LOCAL_USER, inviteCode: inviteCode(), members: [], log: [],
					initiative: fight || {...EMPTY_INITIATIVE, combatants: []}, createdAt, ...content,
				}, {updatedAt});
			}
		}
		if (result.added && parties.all().length > MAX_PARTIES) throw new HttpError(400, "too_many", `Party limit reached (${MAX_PARTIES})`);
		return result;
	}
}
