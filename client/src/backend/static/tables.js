// The tables of other DMs where a character of this browser plays. The own document of a character stays the
// one that the player sees and changes, also without a connection. While the table is open, both copies follow each
// other: the changes of the player go to the table, and the table sends what the DM or the treasury changed.
import {KEEP_MS, applyFields, diffFields, isNewField, isPrivateField, stampChanges, withoutNewFields,
	withoutPrivate} from "../../../../shared/character-fields.js";
import {characterEvent, validateCharacter, validateSummary} from "../../../../shared/character.js";
import {rollDice} from "../../../../shared/dice.js";
import {lineText} from "../../../../shared/roll-table.js";
import {ApiError} from "../../lib/api-error.js";
import {makeSender} from "../../lib/save-queue.js";
import {LOCAL_USER} from "./db.js";
import {newId} from "../../../../server/store.js";
import {readAccess, readAnswer, readCharacter, readEvent, readInvitedId, readInvitedParty, readParty, readSourceOffer, readVersion} from "./answers.js";
import {Channel, greetHost} from "./channel.js";
import {parseInvite, settingsOf} from "./invite.js";
import {EMPTY_VIEWS, WAITING, isWaiting, withWaiting} from "./waiting.js";

/** The pauses before the next try to connect, in seconds. */
const RETRY = [2, 5, 10, 20, 30];
const PING_MS = 20_000;
const ANSWER_MS = 25_000;
const SYNC_MS = 400;
/** The fields that the table may change here: the play state, and what the treasury gives and takes. */
const FROM_TABLE = /^(state\.|inventory\/|order:inventory$|currency\/)/;
/** The parts of a party that the pages can show without the table, as they were last. */
const VIEWS = ["/treasury", "/log", "/notes", "/clocks", "/sidekicks", "/initiative"];
/** The tables that do not know yet that a character left. */
const LEFT = "left0000";
const LEAVE_MS = 5000;
/** A sync that failed for a reason that can pass, such as too many requests. */
const AGAIN_MS = 10_000;
/** The table refused a character that waits. Only the player or the DM can change the reason, so the next try has time. */
const REFUSED_SECONDS = 300;
/** What the player reads when a try to connect failed, by the reason that peer.js gives. */
const STATE_OF_REASON = {blocked: "blocked", broker: "error"};
const MAX_NOTICES = 20;
/** The homebrew that comes over one connection, in characters. More would end the connection (channel.js). */
export const MAX_BREWS_SIZE = 8e6;

const closed = () => new ApiError(503, "table_closed", "The table of the DM is not open now");
const olderLinkKnown = () => new ApiError(400, "invalid", "You know this party already, from an older invite link. If your DM moved to another browser "
	+ "or loaded the party from a file: open the party, select \"More\" and then \"Leave party\", and open the new link again. Your character stays. "
	+ "Do this only when the link comes from your DM.");
const inOtherParty = () => new ApiError(400, "invalid", "Character is already in another party");
const youAreDm = () => new ApiError(400, "invalid", "You are the DM of this party");
const shared = data => ({...withoutPrivate(data), journal: []});

/** What the table says about the changes of this player: {field, kept, rule, lost, value}. Only plain values are for the page. */
function readNotices (list, changes) {
	const plain = v => {
		if (["number", "boolean"].includes(typeof v)) return v;
		if (typeof v === "string") return v.slice(0, 100);
		return Number.isSafeInteger(v?.qty) ? {qty: v.qty} : null;
	};
	return (Array.isArray(list) ? list : []).slice(0, MAX_NOTICES).filter(n => changes.some(c => c.field === n?.field))
		.map(n => ({
			field: n.field, kept: n.kept === true, lost: plain(n.lost), value: plain(n.value),
			...(["locked", "multiclass", "hp", "xp"].includes(n.rule) ? {rule: n.rule} : {}),
		}));
}

export class Tables {
	#lines = new Map(); // partyId -> {channel, asked: Map, state, failures, timer}
	#timers = new Map(); // characterId -> timer of the next sync
	#syncs = new Map(); // characterId -> the sync that runs now
	#sender = makeSender();
	#count = 0;

	constructor ({ledger, live, transport, onState = () => {}}) {
		Object.assign(this, {ledger, store: ledger.store, live, transport, onState, retryAfter: RETRY});
		// A save of an own character in this tab. The event names the local user, because the party is not in this store.
		live.listen(({partyId, event, data, userId}) => {
			if (event === "character" && userId === LOCAL_USER && this.#lines.has(partyId)) this.#plan(partyId, data.id);
		});
	}

	/** Connect to every table that a character of this browser belongs to. */
	async start () {
		for (const {id} of await this.ledger.step(() => this.store.tables.all())) this.#connect(id);
		for (const note of await this.#left()) if (!this.#lines.has(note.id)) this.#sayLeft(note).catch(() => {});
	}

	close () {
		for (const id of [...this.#lines.keys()]) this.#drop(id);
		for (const timer of this.#timers.values()) clearTimeout(timer);
	}

	state (partyId) {
		return this.#lines.get(partyId)?.state || "off";
	}

	/** Whether a try runs now. */
	isBusy (partyId) {
		return Boolean(this.#lines.get(partyId)?.trying);
	}

	/** Connect now to one table, or to all, instead of waiting for the next try. */
	retry (partyId = null) {
		for (const [id, place] of [...this.#lines]) if (place.timer && (!partyId || id === partyId)) {
			clearTimeout(place.timer);
			this.#connect(id);
		}
	}

	/** What went wrong with the last sync of the party, or null. */
	trouble (partyId) {
		return this.#lines.get(partyId)?.trouble || null;
	}

	/** Whether a character of this browser plays in this party of somebody else. Another tab can join or leave too. */
	async has (partyId) {
		const mine = Boolean(partyId) && await this.ledger.step(() => Boolean(this.store.tables.get(partyId)));
		if (mine && !this.#lines.has(partyId)) this.#connect(partyId);
		if (!mine && this.#lines.has(partyId)) this.#drop(partyId);
		return mine;
	}

	/** Whether the table of the party was never open for this browser, so that all its characters wait. */
	isWaiting (partyId) {
		return this.ledger.step(() => Boolean(this.store.tables.get(partyId)?.secret));
	}

	/** What this browser knows of the party of a character, or null. */
	party (partyId) {
		return this.ledger.step(() => (partyId && this.#seen(this.store.tables.get(partyId))) || null);
	}

	/** Inside a step: the party of a table as the pages see it, with the own characters that the table does not have yet. */
	#seen (table, party = table?.party) {
		return table ? withWaiting(table, party, id => this.store.characters.get(id), this.ledger.name) : null;
	}

	/** The rows of these parties for the list of all parties. */
	async rows () {
		return (await this.ledger.step(() => this.store.tables.all().map(table => this.#seen(table)))).map(party => ({
			id: party.id, name: party.name, ruleset: party.ruleset, role: "member", dm: party.dm, members: party.members.length,
			faces: party.members.slice(0, 8).map(m => ({
				characterId: m.characterId, name: m.name, summary: {classes: m.summary?.classes, species: m.summary?.species},
				portrait: m.portrait, picture: m.picture, avatar: m.avatar, crest: m.crest, version: m.version,
			})),
		}));
	}

	/** The party of a character that is not in this browser: one of another player. */
	async partyOf (characterId) {
		return (await this.ledger.step(() => this.store.tables.all())).find(t => t.party.members.some(m => m.characterId === characterId))?.id || null;
	}

	// ----------------------------------------------------------------------------------------------
	// Join and leave

	async join (text, characterId) {
		const invite = parseInvite(text);
		if (!invite) throw new ApiError(400, "invalid", "This is not an invite link. Copy the whole link from your DM.");
		const known = await this.findParty(text);
		if (known) return this.add(known, characterId);
		for (const note of await this.#left()) if (note.code === invite.code) await this.#sayLeft(note).catch(() => {});
		const settings = settingsOf(text);
		let channel;
		try {
			channel = await this.#visit(invite, {once: Boolean(settings)});
		} catch (e) {
			if (e.status === 503 && settings) return this.#wait(invite, settings, characterId);
			throw e;
		}
		const place = this.#place(channel);
		try {
			const answer = await this.#admit(place, null, characterId, invite.code);
			this.#drop(answer.party.id);
			this.#lines.set(answer.party.id, place);
			this.#listen(answer.party.id, place);
			await this.#keepViews(answer.party.id, place);
			return {party: answer.party};
		} catch (e) {
			channel.close();
			throw e;
		}
	}

	/** A connection to the table behind an invite, before this browser is a player there. */
	async #visit (invite, options) {
		let line;
		try {
			line = await this.transport.connect(invite.code, options);
		} catch (e) {
			// The broker answered that nobody has this address, or there was no answer at all.
			if (!e.type || e.type === "peer-unavailable") throw closed();
			throw new ApiError(503, "no_connection", "The app cannot reach the service that joins the browsers. Check your internet connection and try again.");
		}
		const channel = new Channel(line);
		try {
			await greetHost(channel, {mode: "invite", key: invite.secret});
		} catch (e) {
			if (e.refused) throw new ApiError(404, "not_found", "This invite is not valid any more. Ask your DM for a new link.");
			throw new ApiError(502, "table_failed", "The connection to the table of the DM ended too early. Try again.");
		}
		return channel;
	}

	/** Ask the table behind an invite something. The connection ends after that. */
	async #askInvite (text, ask, options) {
		const invite = parseInvite(text);
		if (!invite) throw new ApiError(400, "invalid", "This is not an invite link. Copy the whole link from your DM.");
		const channel = await this.#visit(invite, options);
		const place = this.#place(channel);
		try {
			return await ask(async (path, body) => this.#ask(place, "POST", path, body));
		} finally {
			channel.close();
		}
	}

	/**
	 * The party behind an invite, for a new character: {name, ruleset, sourcePolicy, brews}. While the table is closed, the
	 * link itself says it, and the party has `closed`. `brews` has the abbreviations of the homebrew of the DM.
	 */
	async look (text) {
		const settings = settingsOf(text);
		const brews = settings ? {brews: settings.brews} : {};
		try {
			return await this.#askInvite(text, async ask => {
				const {party} = await ask("/table/party") || {};
				return {party: {...this.#checked(() => readInvitedParty(party)), ...brews}};
			}, {once: Boolean(settings)});
		} catch (e) {
			if (e.status !== 503 || !settings) throw e;
			return {party: {...readInvitedParty(settings.party), ...brews, closed: true}};
		}
	}

	/** Where the DM behind an invite has the rules data from, or null when the DM does not share it. */
	async sourceOf (text) {
		try {
			return await this.#askSource(text);
		} catch (e) {
			const source = e.status === 503 ? settingsOf(text)?.source : null;
			if (source) return source;
			throw e;
		}
	}

	#askSource (text) {
		return this.#askInvite(text, async ask => {
			try {
				const {source} = await ask("/table/source") || {};
				return this.#checked(() => readSourceOffer(source));
			} catch (e) {
				if (e.status === 404) return null;
				throw e;
			}
		});
	}

	/**
	 * The homebrew files of the DM with these ids: {files: [{id, name, text}]}, in this order. A file that does not fit
	 * into this connection stays out, so the page asks again for the rest. A file that is not there any more stays out too.
	 */
	brewsOf (text, ids) {
		return this.#askInvite(text, async ask => {
			const {source} = await ask("/table/source") || {};
			const files = [];
			let left = MAX_BREWS_SIZE;
			const offered = this.#checked(() => readSourceOffer(source)).brews;
			for (const wanted of Array.isArray(ids) ? ids : []) {
				const {id, name, size} = offered.find(b => b.id === wanted) || {size: Infinity};
				if (size > left) continue;
				left -= size;
				try {
					let text = "";
					while (text.length < size) {
						const part = (await ask("/table/homebrew", {id, at: text.length}))?.text;
						if (typeof part !== "string" || !part || text.length + part.length > size) {
							throw new ApiError(502, "table_failed", "The table sent an answer that this app does not understand: not a file");
						}
						text += part;
					}
					files.push({id, name, text});
				} catch (e) {
					if (e.status !== 404) throw e; // the DM deleted the file in the meantime, and the other files still count
				}
			}
			return {files};
		});
	}

	/**
	 * The party of this player that an invite leads to, or null. The DM can have moved the table to a new
	 * address. Then the host behind the new link proves that it has the key of this player.
	 */
	async findParty (text) {
		const {code} = parseInvite(text);
		const waiting = await this.#renewWaiting(text);
		if (waiting) return waiting;
		const tables = await this.ledger.step(() => this.store.tables.all());
		const same = tables.find(t => t.code === code);
		if (same) return same.id;
		for (const {id, user, key} of tables) {
			if (!key || this.state(id) === "online") continue;
			try {
				const channel = new Channel(await this.transport.connect(code));
				await greetHost(channel, {mode: "player", user, key});
				await this.ledger.step(() => {
					const table = this.store.tables.get(id);
					return table && this.store.tables.put({...table, code});
				});
				this.#drop(id);
				await this.#sit(id, this.#place(channel));
				return id;
			} catch (e) {
				if (!e.refused) return null; // nobody is there
			}
		}
		return null;
	}

	/** One more character at a table where this player sits already. While it is closed, the character waits. */
	async add (partyId, characterId) {
		if (this.state(partyId) !== "online") return this.#waitAt(await this.#table(partyId), characterId);
		const answer = await this.#admit(this.#open(partyId), partyId, characterId);
		return {party: answer.party};
	}

	/**
	 * The party of this browser that the invite names, although its table has another address: {id, name}, or null. The DM
	 * moved to another browser, or loaded a file there. Such a table cannot prove that it has the key of this player.
	 * An error says that nobody could ask the table.
	 */
	async olderLink (text) {
		const invite = parseInvite(text);
		if (!invite || !(await this.ledger.step(() => this.store.tables.all().length))) return null;
		const id = await this.#askInvite(text, ask => this.#invitedId(ask));
		return this.ledger.step(() => {
			const table = id && this.store.tables.get(id);
			return table && table.code !== invite.code ? {id, name: table.party.name} : null;
		});
	}

	/** The id of the party behind an invite, or null when the app of the DM is too old to say it. */
	async #invitedId (ask) {
		try {
			const {party} = await ask("/table/party") || {};
			return readInvitedId(party);
		} catch (e) {
			if (e.status === 404) return null;
			throw e;
		}
	}

	// ----------------------------------------------------------------------------------------------
	// Characters that wait for the table (waiting.js)

	/** Bind a character to the party of a link whose table is closed. */
	async #wait ({code, secret}, {party}, characterId) {
		const known = await this.ledger.step(() => {
			if (this.store.parties.get(party.id)) throw youAreDm();
			return this.store.tables.get(party.id);
		});
		if (known) throw olderLinkKnown();
		return this.#waitAt({id: party.id, code, secret, party, characters: {}, views: EMPTY_VIEWS}, characterId);
	}

	async #waitAt (table, characterId) {
		await this.#own(characterId);
		const party = await this.ledger.step(async () => {
			const doc = this.store.characters.get(characterId);
			const now = this.store.tables.get(table.id) || table;
			if (doc.partyId && doc.partyId !== table.id) throw inOtherParty();
			if (doc.data.ruleset !== now.party.ruleset) throw new ApiError(400, "ruleset_mismatch", `This party uses the ${now.party.ruleset} rules`);
			const next = {...now, characters: {...now.characters, [characterId]: now.characters[characterId] || WAITING}};
			await this.store.tables.put(next);
			await this.store.characters.put({...doc, partyId: table.id, version: doc.version + 1});
			await this.#noteLeft(table.id, characterId, null);
			return this.#seen(next);
		});
		if (!this.#lines.has(table.id)) this.#connect(table.id);
		return {party};
	}

	/**
	 * A newer link of a party where this browser only waits: the DM made a new invite, or moved to another browser. The party
	 * takes the invite and the settings of the link. Gives its id, or null when the link is for no such party.
	 */
	async #renewWaiting (text) {
		const {code, secret} = parseInvite(text);
		const party = settingsOf(text)?.party;
		const {id, changed} = await this.ledger.step(async () => {
			const table = this.store.tables.all().find(t => !t.key && (t.code === code || t.id === party?.id));
			if (!table) return {id: null};
			const next = {...table, code, secret, party: party?.id === table.id ? party : table.party};
			if (JSON.stringify(next) === JSON.stringify(table)) return {id: table.id};
			await this.store.tables.put(next);
			return {id: table.id, changed: true};
		});
		if (changed) {
			this.#drop(id);
			this.#connect(id);
		}
		return id;
	}

	/**
	 * The table is open: the characters that wait join it. False when this player still has no key after that, because the
	 * table refused all of them. `trouble` then says why.
	 */
	async #joinWaiting (partyId, place) {
		const {characters, code, key} = await this.#table(partyId);
		let access = key ? undefined : code;
		for (const id of Object.keys(characters)) if (isWaiting(characters[id])) {
			try {
				await this.#admit(place, partyId, id, access);
				access = undefined;
			} catch (e) {
				if (e.status === 429 || e.status >= 500) throw e; // the next connection tries again
				place.trouble = e.message;
			}
		}
		return !access;
	}

	/** What this browser alone can refuse, before the table takes the character. */
	async #checkInvited (place, code) {
		const id = await this.#invitedId(path => this.#ask(place, "POST", path));
		await this.ledger.step(() => {
			if (id && this.store.parties.get(id)) throw youAreDm();
			const table = id && this.store.tables.get(id);
			if (table && table.code !== code) throw olderLinkKnown();
		});
	}

	/** Send the character to the table, and note what the table has. */
	async #admit (place, partyId, characterId, code) {
		const doc = await this.#own(characterId);
		if (code) await this.#checkInvited(place, code);
		if (doc.partyId && doc.partyId !== partyId) throw inOtherParty();
		// A table with an older version drops the new fields without a word. A sync finds out what it knows.
		const mine = withoutNewFields(shared(doc.data));
		const answer = await this.#ask(place, "POST", "/table/join", {name: this.ledger.name, character: {id: doc.id, data: mine, summary: doc.summary}});
		const party = this.#checked(() => readParty(answer.party));
		const version = this.#checked(() => readVersion(answer));
		const access = code ? {code, ...this.#checked(() => readAccess(answer))} : {};
		if (partyId && party.id !== partyId) throw new ApiError(502, "table_failed", "The table answered for another party");
		await this.ledger.step(async () => {
			// A party of this browser with the same id would get mixed up with the one of the table.
			if (this.store.parties.get(party.id)) throw youAreDm();
			const now = this.store.characters.get(characterId);
			if (!now) throw new ApiError(404, "not_found", "Character not found");
			const {secret: _, ...table} = this.store.tables.get(party.id) || {id: party.id, characters: {}};
			// Else the DM of one party could take the place of another one.
			if (code && table.code && table.code !== code) throw new ApiError(400, "invalid", "This invite names a party that you know from another DM");
			await this.store.tables.put({...table, ...access, party, characters: {...table.characters, [characterId]: {version, theirs: mine, mine}}});
			await this.store.characters.put({...now, partyId: party.id, version: now.version + 1});
			await this.#noteLeft(party.id, characterId, null);
		});
		if (diffFields(mine, shared(doc.data)).length) this.#plan(party.id, characterId);
		return {party};
	}

	/** Leave with one character. This always works. A table that does not answer learns it at the next connection. */
	async leave (partyId, characterId) {
		const place = this.#lines.get(partyId);
		const waits = isWaiting((await this.#table(partyId)).characters[characterId]);
		const told = waits || place?.state === "online"
			&& await this.#ask(place, "POST", `/api/parties/${partyId}/leave`, {characterId}, LEAVE_MS).then(() => true, e => e.status === 404);
		await this.#forget(partyId, characterId, {told});
		return {ok: true};
	}

	/** The notes about tables that do not know yet that a character left. After a while, nobody waits for it any more. */
	#left () {
		return this.ledger.step(() => (this.store.settings.get(LEFT)?.list || []).filter(n => Date.now() - n.at < KEEP_MS));
	}

	/** Inside a step: note that a character left, with the key for that table. Without `table`, the note goes. */
	async #noteLeft (partyId, characterId, table) {
		const list = this.store.settings.get(LEFT)?.list || [];
		if (!table && !list.some(n => n.id === partyId)) return;
		const rest = list.filter(n => n.id !== partyId || n.characterId !== characterId);
		if (table) rest.push({id: partyId, characterId, code: table.code, user: table.user, key: table.key, at: Date.now()});
		await this.store.settings.put({id: LEFT, list: rest.slice(-50)});
	}

	/** Tell a table that a character left while it was closed. */
	async #sayLeft (note, place = null) {
		let channel = null;
		try {
			if (!place) {
				channel = new Channel(await this.transport.connect(note.code));
				await greetHost(channel, {mode: "player", user: note.user, key: note.key});
			}
			await this.#ask(place || this.#place(channel), "POST", `/api/parties/${note.id}/leave`, {characterId: note.characterId}, LEAVE_MS);
		} catch (e) {
			// Refused or not found: the DM removed the character already.
			if (!e.refused && ![403, 404].includes(e.status)) throw e;
		} finally {
			channel?.close();
		}
		await this.ledger.step(() => this.#noteLeft(note.id, note.characterId, null));
	}

	/** Take one character out of the party here, or all of them. */
	async #forget (partyId, characterId = null, {told = true, gone = false} = {}) {
		const left = await this.ledger.step(async () => {
			const table = this.store.tables.get(partyId);
			if (!table) return 0;
			if (!told) await this.#noteLeft(partyId, characterId, table);
			const characters = {...table.characters};
			for (const id of characterId ? [characterId] : Object.keys(characters)) {
				delete characters[id];
				const doc = this.store.characters.get(id);
				if (doc?.partyId === partyId) await this.store.characters.put({...doc, partyId: null, version: doc.version + 1});
				if (doc) this.live.publish(partyId, "character", characterEvent({...doc, version: doc.version + 1}));
			}
			const count = Object.keys(characters).length;
			if (count) await this.store.tables.put({...table, characters});
			else {
				await this.store.tables.delete(partyId);
				this.live.publish(partyId, "party", {deleted: true, ...(gone ? {gone: table.party.name} : {})});
			}
			return count;
		});
		if (!left) this.#drop(partyId);
	}

	// ----------------------------------------------------------------------------------------------
	// Connection

	#place (channel) {
		return {channel, asked: new Map(), state: "online", failures: 0, timer: null};
	}

	/** End the connection for good. */
	#drop (partyId) {
		const place = this.#lines.get(partyId);
		this.#lines.delete(partyId);
		clearTimeout(place?.timer);
		place?.channel?.close();
		this.onState(partyId);
	}

	#open (partyId) {
		const place = this.#lines.get(partyId);
		if (place?.state !== "online") throw closed();
		return place;
	}

	async #connect (partyId) {
		const old = this.#lines.get(partyId);
		// the notice of the last try stays
		const place = {
			channel: null, asked: new Map(), state: old?.failures ? old.state : "connecting", trying: true, failures: old?.failures || 0, timer: null,
		};
		this.#lines.set(partyId, place);
		this.onState(partyId);
		let channel = null;
		try {
			const table = await this.ledger.step(() => this.store.tables.get(partyId));
			if (!table) return void this.#lines.delete(partyId);
			channel = new Channel(await this.transport.connect(table.code));
			await greetHost(channel, table.key ? {mode: "player", user: table.user, key: table.key} : {mode: "invite", key: table.secret});
			if (this.#lines.get(partyId) !== place) return channel.close();
			Object.assign(place, {channel, trouble: null});
			if (!await this.#joinWaiting(partyId, place)) {
				this.#retry(partyId, place, "waiting", REFUSED_SECONDS);
				return channel.close();
			}
			if (this.#lines.get(partyId) !== place) return channel.close();
			await this.#sit(partyId, Object.assign(place, {state: "online", trying: false, failures: 0}));
		} catch (e) {
			// Somebody else can answer "refused" too, so the player decides whether to leave.
			this.#retry(partyId, place, e.refused ? "refused" : STATE_OF_REASON[e.reason] || "offline");
			channel?.close(); // the next try has a connection of its own, and events must not come from both
		}
	}

	/** The connection stands. */
	#sit (partyId, place) {
		this.#lines.set(partyId, place);
		this.#listen(partyId, place);
		return this.#catchUp(partyId, place);
	}

	#retry (partyId, place, state, seconds = this.retryAfter[Math.min(place.failures++, this.retryAfter.length - 1)]) {
		if (this.#lines.get(partyId) !== place || place.timer) return;
		Object.assign(place, {state, trying: false});
		place.timer = setTimeout(() => this.#connect(partyId), seconds * 1000);
		this.onState(partyId);
	}

	#listen (partyId, place) {
		let heard = Date.now();
		const ping = setInterval(() => {
			if (Date.now() - heard > PING_MS * 2.5) place.channel.close();
			else place.channel.send({t: "ping"});
		}, PING_MS);
		place.channel.listen(message => {
			heard = Date.now();
			if (message.t === "answer") this.#answered(place, message);
			else if (message.t === "event") this.#event(partyId, message);
			else if (message.t === "gone") this.#forget(partyId, null, {gone: true}).catch(console.error);
		}, () => {
			clearInterval(ping);
			for (const {reject} of place.asked.values()) reject(closed());
			place.asked.clear();
			this.#retry(partyId, place, "offline");
		});
		this.onState(partyId);
	}

	#answered (place, {n, status, error, message, body}) {
		const waiting = place.asked.get(n);
		if (!waiting) return;
		place.asked.delete(n);
		if (status) waiting.reject(new ApiError(Number(status) || 500, String(error), String(message).slice(0, 300)));
		else waiting.resolve(body);
	}

	/** One request to a table. The table decides what this player may do. */
	async ask (partyId, method, path, body) {
		return this.#ask(this.#open(partyId), method, path, body);
	}

	#ask (place, method, path, body, ms = ANSWER_MS) {
		// The connection can end between the start of a sync and its question. Nobody would answer then.
		if (place.channel.closed) return Promise.reject(closed());
		return new Promise((resolve, reject) => {
			const n = ++this.#count;
			const end = fn => value => {
				clearTimeout(timer);
				place.asked.delete(n);
				fn(value);
			};
			const timer = setTimeout(end(() => reject(closed())), ms);
			place.asked.set(n, {resolve: end(resolve), reject: end(reject)});
			// Before `#listen`, the first question of a new player waits for its answer here.
			place.channel.onMessage ||= message => message.t === "answer" && this.#answered(place, message);
			place.channel.onClose ||= () => place.asked.get(n)?.reject(closed());
			place.channel.send({t: "request", n, method, path, body});
		});
	}

	// ----------------------------------------------------------------------------------------------
	// Requests of the pages

	async request (partyId, method, path, body) {
		const base = `/api/parties/${partyId}`;
		if (path === `${base}/leave`) {
			if (await this.#isOwn(partyId, body?.characterId)) return this.leave(partyId, body.characterId);
			throw new ApiError(403, "forbidden", "Not allowed");
		}
		const place = this.#lines.get(partyId);
		if (place?.state !== "online") {
			const known = method === "GET" && await this.#lastKnown(partyId, path);
			if (known) return known;
			// Playing goes on without the table: the dice roll here, and only this player sees them.
			if (method === "POST" && path === `${base}/rolls`) return {roll: this.#rollHere(body)};
			throw closed();
		}
		const characterId = body?.characterId;
		const treasury = path.startsWith(`${base}/treasury/`) && await this.#isOwn(partyId, characterId);
		let sent = body;
		if (treasury) {
			await this.sync(partyId, characterId);
			sent = await this.ledger.step(() => {
				const known = this.store.tables.get(partyId).characters[characterId];
				// The page names the version of this browser. The table has its own count.
				if (body.version === undefined) return body;
				return {...body, version: body.version === this.store.characters.get(characterId)?.version ? known.version : -1};
			});
		}
		let raw;
		try {
			raw = await this.#ask(place, method, path, sent);
		} catch (e) {
			// The browser of the DM went away in the meantime, and the page shows the same as without the table.
			const known = method === "GET" && e.code === "table_closed" && await this.#lastKnown(partyId, path);
			if (known) return known;
			throw e;
		}
		if (method === "GET" && path === base) return this.#withOwn(partyId, await this.#keepParty(partyId, raw.party));
		// The treasury has changed already, so a sync that fails now is no error of this request. The next one brings it.
		if (treasury) await this.sync(partyId, characterId).catch(() => this.#plan(partyId, characterId, AGAIN_MS));
		const answer = this.#checked(() => readAnswer(raw));
		if (method === "GET" && VIEWS.includes(path.slice(base.length))) await this.#keepView(partyId, path.slice(base.length), answer);
		return answer;
	}

	/** What this browser can show of a party without the table: the party or a part of it as it was last, or null. */
	async #lastKnown (partyId, path) {
		const table = await this.#table(partyId);
		const part = path.slice(`/api/parties/${partyId}`.length);
		return part ? table.views?.[part] || null : this.#withOwn(partyId, table.party);
	}

	/** The answer with a party. An own character has its newest values here, the table gets them with the next sync. */
	#withOwn (partyId, answer) {
		return this.ledger.step(() => {
			const party = this.#seen(this.store.tables.get(partyId), answer) || answer;
			return {party: {...party, members: party.members.map(m => {
				const doc = party.myCharacters.includes(m.characterId) ? this.store.characters.get(m.characterId) : null;
				if (doc?.ownerId !== LOCAL_USER) return m;
				return {...m, name: doc.data.name, summary: doc.summary, state: doc.data.state, level: doc.data.levels.length};
			})}};
		});
	}

	/** Read a character of another player at the table. */
	async character (partyId, id) {
		const {character} = await this.#ask(this.#open(partyId), "GET", `/api/characters/${id}`);
		return {character: this.#checked(() => readCharacter(character, id, partyId))};
	}

	/** The uploaded picture of a character of another player. */
	async picture (partyId, id) {
		return (await this.#ask(this.#open(partyId), "GET", `/api/characters/${id}/portrait`)).portrait;
	}

	#rollHere (body) {
		const mode = ["advantage", "disadvantage"].includes(body?.mode) ? body.mode : "normal";
		let result;
		try {
			result = rollDice(String(body?.expression || ""), {mode});
		} catch (e) {
			throw new ApiError(400, "bad_dice", e.message);
		}
		return {
			id: newId(), at: new Date().toISOString(), label: body.label || null, text: lineText(body.lines, result.total), kind: body.kind || "other",
			characterId: body.characterId || null, characterName: null, result, local: true,
		};
	}

	/** The pages read an answer without a check, so a wrong one ends here. */
	#checked (read) {
		try {
			return read();
		} catch (e) {
			throw new ApiError(502, "table_failed", `The table sent an answer that this app does not understand: ${e.message}`);
		}
	}

	async #table (partyId) {
		const table = await this.ledger.step(() => this.store.tables.get(partyId));
		if (!table) throw new ApiError(404, "not_found", "Party not found");
		return table;
	}

	async #keepParty (partyId, answer) {
		const party = this.#checked(() => readParty(answer));
		if (party.id !== partyId) throw new ApiError(502, "table_failed", "The table answered for another party");
		const missing = await this.ledger.step(async () => {
			const table = this.store.tables.get(partyId);
			if (table && JSON.stringify(table.party) !== JSON.stringify(party)) await this.store.tables.put({...table, party});
			const known = Object.keys(table?.characters || {}).filter(id => !isWaiting(table.characters[id]));
			return known.filter(id => !party.myCharacters.includes(id));
		});
		// The DM removed one of several characters. The sync asks the table and frees the character.
		for (const id of missing) this.#plan(partyId, id);
		return party;
	}

	/** Load the parts once, so that every page of the party opens later without the table. */
	#keepViews (partyId, place) {
		return Promise.all(VIEWS.map(async view => {
			const answer = await this.#ask(place, "GET", `/api/parties/${partyId}${view}`).catch(e => {
				// The app of the DM can be older than this one. Then it does not have every part.
				if (e.status === 404) return null;
				throw e;
			});
			if (answer) await this.#keepView(partyId, view, this.#checked(() => readAnswer(answer)));
		}));
	}

	#keepView (partyId, view, answer) {
		return this.ledger.step(async () => {
			const table = this.store.tables.get(partyId);
			if (table && JSON.stringify(table.views?.[view]) !== JSON.stringify(answer)) {
				await this.store.tables.put({...table, views: {...table.views, [view]: answer}});
			}
		});
	}

	async #isOwn (partyId, characterId) {
		return typeof characterId === "string" && Object.hasOwn((await this.#table(partyId)).characters, characterId);
	}

	async #own (characterId) {
		const doc = await this.ledger.step(() => this.store.characters.get(String(characterId)));
		if (doc?.ownerId !== LOCAL_USER) throw new ApiError(404, "not_found", "Character not found");
		return doc;
	}

	async #event (partyId, {event, data}) {
		if (typeof event !== "string" || data === null || typeof data !== "object") return;
		try {
			// The version of an own character at the table means nothing to the pages here. The sync tells them.
			if (event === "character" && await this.#isOwn(partyId, data.id)) return this.#plan(partyId, data.id);
			// Only a table that ends the connection with "gone" ends the party here.
			if (event === "party" && data.deleted) return;
			// For example a level that is open now. This browser checks it too.
			if (event === "party") await this.#keepParty(partyId, (await this.ask(partyId, "GET", `/api/parties/${partyId}`)).party);
			const checked = readEvent(event, data);
			// This browser keeps no copy of a sidekick that the DM does not share any more.
			const kept = event === "sidekicks" && checked?.op === "delete" ? (await this.#table(partyId)).views?.["/sidekicks"] : null;
			if (kept) await this.#keepView(partyId, "/sidekicks", {...kept, sidekicks: kept.sidekicks.filter(x => x.id !== checked.id)});
			if (checked) this.live.page(partyId, event, checked);
		} catch { /* the party is gone in the meantime, or the event is not one of this app */ }
	}

	// ----------------------------------------------------------------------------------------------
	// The two copies of a character

	async #catchUp (partyId, place) {
		await this.#keepParty(partyId, (await this.#ask(place, "GET", `/api/parties/${partyId}`)).party);
		await this.#keepViews(partyId, place);
		await this.#joinWaiting(partyId, place); // one can have come during the start of the connection
		await this.#ask(place, "POST", "/table/name", {name: this.ledger.name});
		for (const note of await this.#left()) if (note.id === partyId) await this.#sayLeft(note, place).catch(() => {});
		for (const id of Object.keys((await this.#table(partyId)).characters)) await this.sync(partyId, id).catch(e => this.#syncFailed(partyId, id, e));
		this.live.page(partyId, "party", {reload: true});
	}

	/** The name of the player changed. */
	async rename () {
		for (const place of this.#lines.values()) {
			if (place.state === "online") this.#ask(place, "POST", "/table/name", {name: this.ledger.name}).catch(() => {});
		}
	}

	#plan (partyId, characterId, ms = SYNC_MS) {
		clearTimeout(this.#timers.get(characterId));
		this.#timers.set(characterId, setTimeout(() => this.sync(partyId, characterId).catch(e => this.#syncFailed(partyId, characterId, e)), ms));
	}

	/** Try again when the reason can pass. Else the player must know that the table has an old state. */
	#syncFailed (partyId, characterId, e) {
		const place = this.#lines.get(partyId);
		if (place?.state !== "online") return; // the next connection brings both together
		if (e.status === 429 || e.status >= 500) return this.#plan(partyId, characterId, AGAIN_MS);
		place.trouble = e.message;
		this.onState(partyId);
	}

	/** The values that got lost when both copies came together. The page that shows them reads them once. */
	takeNotices (characterId) {
		return this.ledger.step(async () => {
			const table = this.store.tables.get(this.store.characters.get(characterId)?.partyId);
			const {notices = [], ...known} = table?.characters[characterId] || {};
			if (notices.length) await this.store.tables.put({...table, characters: {...table.characters, [characterId]: known}});
			return notices;
		});
	}

	/** Bring both copies together. One sync of a character runs at a time. */
	sync (partyId, characterId) {
		clearTimeout(this.#timers.get(characterId));
		const run = (this.#syncs.get(characterId) || Promise.resolve()).catch(() => {}).then(() => this.#sync(partyId, characterId));
		this.#syncs.set(characterId, run);
		return run;
	}

	async #sync (partyId, characterId) {
		const place = this.#open(partyId);
		const start = await this.ledger.step(() => ({
			doc: {...this.store.characters.get(characterId)}, known: this.store.tables.get(partyId)?.characters[characterId],
		}));
		if (!start.doc.id || !start.known || isWaiting(start.known)) return;
		const {doc, known} = start;
		const now = Date.now();
		// A change without a time counts as older than the history.
		const ageOf = c => Math.max(0, now - (doc.times?.[c.field]?.[0] ?? now - KEEP_MS - 1));
		const found = diffFields(known.mine, doc.data).filter(c => !isPrivateField(c.field)).map(c => ({...c, age: ageOf(c)}));
		// The next sync tries the fields again that the table does not know.
		const unknown = place.older ? found.filter(c => isNewField(c.field)) : [];
		const changes = found.filter(c => !unknown.includes(c));
		let answer;
		try {
			const patch = {sender: this.#sender, version: known.version, changes, summary: doc.summary};
			answer = await this.#ask(place, "PATCH", `/api/characters/${characterId}`, patch);
		} catch (e) {
			// The DM removed this character, and another one of this player stays.
			if (e.status === 404) return this.#forget(partyId, characterId);
			// The DM has an older version of the app. Everything else of the character still goes there.
			if (e.status === 400 && !place.older && changes.some(c => isNewField(c.field))) {
				place.older = true;
				return this.#sync(partyId, characterId);
			}
			throw e;
		}
		const version = this.#checked(() => readVersion(answer));
		const notices = readNotices(answer.notices, changes);
		if (place.trouble) {
			place.trouble = null;
			this.onState(partyId);
		}
		// Without `data`, the table has what it had before, with the changes from here.
		const theirs = answer.data ? shared(validateCharacter(answer.data)) : applyFields(known.theirs, changes);
		await this.ledger.step(async () => {
			const table = this.store.tables.get(partyId);
			const latest = this.store.characters.get(characterId);
			if (!table?.characters[characterId] || !latest) return;
			// Another tab of this browser did the same work in the meantime. The next sync starts from its result.
			if (table.characters[characterId].version !== known.version) return void this.#plan(partyId, characterId);
			// What the player changed while the request ran stays. The next sync sends it.
			const later = new Set(diffFields(doc.data, latest.data).map(c => c.field));
			const before = applyFields(applyFields(known.theirs, known.unseen || []), changes);
			const all = diffFields(before, theirs).filter(c => FROM_TABLE.test(c.field));
			const news = all.filter(c => !later.has(c.field));
			// The next sync looks at the others again. The player can have taken the own change back by then.
			const unseen = all.filter(c => later.has(c.field)).map(c => ({field: c.field, value: c.old}));
			if (unseen.length) this.#plan(partyId, characterId);
			// The rule of the party refused new class levels, so the ones from before come back.
			const refused = notices.some(n => n.field === "levels" && n.rule) ? changes.find(c => c.field === "levels") : null;
			const levels = later.has("levels") ? null : refused;
			if (levels) news.push({field: "levels", old: levels.value, value: levels.old});
			// The table never took the refused levels, so the next sync asks for the levels of then again.
			const back = refused ? [{field: "levels", value: refused.old}] : [];
			const mine = applyFields(doc.data, [...news, ...back, ...unknown.map(c => ({field: c.field, value: c.old}))]);
			const next = news.length ? validateCharacter(applyFields(latest.data, news)) : latest.data;
			if (news.length || notices.length) {
				const saved = {
					...latest, data: next, summary: levels ? validateSummary(answer.summary) : latest.summary,
					times: stampChanges(latest.times, latest.data, next, {now}), version: latest.version + 1, updatedAt: new Date(now).toISOString(),
				};
				await this.store.characters.put(saved);
				this.live.publish(partyId, "character", characterEvent(saved));
			}
			const notes = [...(table.characters[characterId].notices || []), ...notices].slice(-MAX_NOTICES);
			const entry = {version, theirs, mine: shared(mine), ...(unseen.length ? {unseen} : {}), notices: notes};
			await this.store.tables.put({...table, characters: {...table.characters, [characterId]: entry}});
		});
	}
}
