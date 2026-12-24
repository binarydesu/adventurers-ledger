// The Ledger without a server: the API of the server (server/api.js) runs in this browser, with documents in the
// database of the browser. So both editions have the same rules, checks and routes. This file has no browser code, so
// tests can run it with a database in memory.
import {registerApi} from "../../../../server/api.js";
import {HttpError, RateLimiter, Router} from "../../../../server/http.js";
import {DataService} from "../../../../server/datasvc.js";
import {isId} from "../../../../server/store.js";
import {validateCharacter, validateSummary} from "../../../../shared/character.js";
import {withoutPrivate} from "../../../../shared/character-fields.js";
import {ApiError} from "../../lib/api-error.js";
import {addCounts} from "./counts.js";
import {LOCAL_USER} from "./db.js";
import {sha256} from "./sha256.js";

export const MAX_CHARACTERS = 200;
const MAX_CHARACTER_BYTES = 1.5 * 1024 * 1024;
const PROFILE = "profile0";
const ROUTES_RE = /^\/api\/(data|characters|parties)(\/|$)/;
/** A list names an uploaded picture by the start of its hash. The pages get the picture itself from `pictures`. */
export const MARK_LENGTH = 32;
// Control characters and bidirectional overrides have no place in a name.
const BAD_CHARS_RE = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

export const cleanName = (name, dflt) => String(name ?? "").replace(BAD_CHARS_RE, " ").trim().slice(0, 40) || dflt;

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
		this.api = registerApi(this.router, {cfg: {registration: "closed", fivetoolsPublicUrl: siteUrl, storageDir: ""}, store: store.forApi(), auth, data: this.data, live, images: null, limiter: new RateLimiter(), awayParty: id => this.#awayParty(id)});
	}

	/** The rules of a party at the table of somebody else, so that a character here also follows them without the table. */
	#awayParty (id) {
		const party = this.store.tables.get(id)?.party;
		return party ? {ruleset: party.ruleset, leveling: party.leveling, dmId: null, members: party.members.map(m => ({characterId: m.characterId, level: m.granted ?? undefined}))} : null;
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
		if (!match || match.methodNotAllowed || !ROUTES_RE.test(url.pathname) || url.pathname.endsWith("/events")) throw new HttpError(404, "not_found", "Not found");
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
		for (const doc of this.store.characters.all()) if (doc.ownerId !== LOCAL_USER && !this.store.parties.get(doc.partyId)) await this.store.characters.delete(doc.id);
	}

	/** Every user of a party: the game master and the players. */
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
	 * player: this copy is what the game master and the others see. The journal and the plan are private and never come here.
	 */
	async admit (party, player, character) {
		const {id, data, summary} = character || {};
		if (!isId(id)) throw new HttpError(400, "invalid", "Invalid character");
		const have = this.store.characters.get(id);
		if (have && have.ownerId !== player.id) throw new HttpError(409, "conflict", "This character is already in a party of this DM, from another browser or an earlier visit. The DM has to remove it there first.");
		const checked = {...withoutPrivate(validateCharacter(withoutPrivate(data || {}))), journal: []};
		if (JSON.stringify(checked).length > MAX_CHARACTER_BYTES) throw new HttpError(413, "too_large", "The character is too large");
		const at = new Date(this.now()).toISOString();
		await this.store.characters.put({id, ownerId: player.id, partyId: have?.partyId || null, createdAt: have?.createdAt || at, updatedAt: at, version: (have?.version || 0) + 1, data: checked, summary: validateSummary(summary)});
		// The name can be new.
		party.players = [...(party.players || []).filter(p => p.id !== player.id), player];
		// The route of the server checks the rules version and the number of characters.
		const res = await this.handle({id: player.id, username: player.name, role: "user"}, "POST", "/api/parties/join", {code: party.inviteCode, characterId: id});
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

	/** The own characters. Parties stay out: a party file would hold the keys of the players. */
	backup () {
		return this.step(() => ({
			app: "adventurers-ledger", kind: "backup",
			characters: this.store.characters.all().filter(c => c.ownerId === LOCAL_USER).map(({id, createdAt, updatedAt, data, summary}) => ({id, createdAt, updatedAt, data, summary})),
		}));
	}

	/** Load a backup file. A character that is here already stays, unless the one in the file is newer. */
	restore (file) {
		return this.step(async () => {
			const bad = message => new HttpError(400, "invalid", message);
			if (file?.app !== "adventurers-ledger" || file.kind !== "backup" || !Array.isArray(file.characters)) throw bad("This is not a backup file of this app");
			const own = this.store.characters.all().filter(c => c.ownerId === LOCAL_USER);
			const result = {added: 0, updated: 0, kept: 0};
			for (const c of file.characters) {
				if (!isId(c?.id) || Number.isNaN(Date.parse(c.updatedAt))) throw bad("The backup file is damaged");
				const updatedAt = new Date(c.updatedAt).toISOString();
				const old = this.store.characters.get(c.id);
				// The copy of a character of a player is not an own character, and nobody may replace it with a file.
				if (old && old.ownerId !== LOCAL_USER) throw bad("The backup file has a character that belongs to a player of your party");
				const doc = {
					id: c.id, ownerId: LOCAL_USER, partyId: old?.partyId || null, createdAt: Number.isNaN(Date.parse(c.createdAt)) ? updatedAt : new Date(c.createdAt).toISOString(), updatedAt,
					// An open tab knows the old version. The next number makes it load the document again.
					version: (old?.version || 0) + 1, data: validateCharacter(c.data), summary: validateSummary(c.summary),
				};
				if (old && old.updatedAt >= updatedAt) result.kept++;
				else {
					if (old) result.updated++;
					else result.added++;
					await this.store.characters.put(doc);
					// The party gets it like any other save.
					if (doc.partyId) this.live.publish(doc.partyId, "character", {id: doc.id, name: doc.data.name, summary: doc.summary, state: doc.data.state, look: {}, version: doc.version});
				}
			}
			if (own.length + result.added > MAX_CHARACTERS) throw new HttpError(400, "too_many", `Character limit reached (${MAX_CHARACTERS})`);
			return result;
		});
	}
}
