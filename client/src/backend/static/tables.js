// The tables of other game masters where a character of this browser plays. The own document of a character stays the
// one that the player sees and changes, also without a connection. While the table is open, both copies follow each
// other: the changes of the player go to the table, and the table sends what the game master or the treasury changed.
import {applyFields, diffFields, isPrivateField, stampChanges, withoutPrivate} from "../../../../shared/character-fields.js";
import {PICTURES, cleanAvatar} from "../../../../shared/avatar.js";
import {validateCharacter, validateState, validateSummary} from "../../../../shared/character.js";
import {cleanCrest} from "../../../../shared/crest.js";
import {parseLeveling} from "../../../../shared/leveling.js";
import {rollDice} from "../../../../shared/dice.js";
import {ApiError} from "../../lib/api-error.js";
import {makeSender} from "../../lib/save-queue.js";
import {LOCAL_USER} from "./db.js";
import {newId} from "../../../../server/store.js";
import {Channel, greetHost} from "./channel.js";

const INVITE_RE = /(?:^|\/)([A-Z2-7]{26})\.([A-Z2-7]{26})$/i;
const RETRY = [2, 5, 10, 20, 30];
const PING_MS = 20_000;
const ANSWER_MS = 25_000;
const SYNC_MS = 400;
/** The fields that the table may change here: the play state, and what the treasury gives and takes. */
const FROM_TABLE = /^(state\.|inventory\/|order:inventory$|currency\/)/;
/** The parts of a party that the pages can show without the table, as they were last. */
const VIEWS = ["/treasury", "/log", "/notes", "/initiative"];
const levelOf = n => (Number.isInteger(n) && n >= 0 && n <= 20 ? n : null);
const MARK_RE = /^[0-9a-f]{32}$/;

/** The invite of a link or of a pasted code, or null. */
export function parseInvite (text) {
	const m = INVITE_RE.exec(String(text || "").trim());
	return m ? {code: m[1].toUpperCase(), secret: m[2].toUpperCase()} : null;
}

export const isInvite = text => parseInvite(text) !== null;

const closed = () => new ApiError(503, "table_closed", "The table of the game master is not open now");
const shared = data => ({...withoutPrivate(data), journal: []});

export class Tables {
	#lines = new Map(); // partyId -> {channel, asked: Map, state, failures, timer}
	#timers = new Map(); // characterId -> timer of the next sync
	#syncs = new Map(); // characterId -> the sync that runs now
	#sender = makeSender();
	#count = 0;

	constructor ({ledger, live, transport, onState = () => {}}) {
		Object.assign(this, {ledger, store: ledger.store, live, transport, onState});
		// A save of an own character in this tab. The event names the local user, because the party is not in this store.
		live.listen(({partyId, event, data, userId}) => {
			if (event === "character" && userId === LOCAL_USER && this.#lines.has(partyId)) this.#plan(partyId, data.id);
		});
	}

	/** Connect to every table that a character of this browser belongs to. */
	async start () {
		for (const {id} of await this.ledger.step(() => this.store.tables.all())) this.#connect(id);
	}

	close () {
		for (const id of [...this.#lines.keys()]) this.#drop(id);
		for (const timer of this.#timers.values()) clearTimeout(timer);
	}

	state (partyId) {
		return this.#lines.get(partyId)?.state || "off";
	}

	/** Whether a character of this browser plays in this party of somebody else. Another tab can join or leave too. */
	async has (partyId) {
		const mine = Boolean(partyId) && await this.ledger.step(() => Boolean(this.store.tables.get(partyId)));
		if (mine && !this.#lines.has(partyId)) this.#connect(partyId);
		if (!mine && this.#lines.has(partyId)) this.#drop(partyId);
		return mine;
	}

	/** What this browser knows of the party of a character, or null. */
	party (partyId) {
		return this.ledger.step(() => (partyId && this.store.tables.get(partyId)?.party) || null);
	}

	/** The rows of these parties for the list of all parties. */
	async rows () {
		return (await this.ledger.step(() => this.store.tables.all())).map(({id, party}) => ({
			id, name: party.name, ruleset: party.ruleset, role: "member", dm: party.dm, members: party.members.length,
			faces: party.members.slice(0, 8).map(m => ({characterId: m.characterId, name: m.name, summary: {classes: m.summary?.classes, species: m.summary?.species}, portrait: m.portrait, picture: m.picture, avatar: m.avatar, crest: m.crest, version: m.version})),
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
		if (!invite) throw new ApiError(400, "invalid", "This is not an invite of a party");
		let line;
		try {
			line = await this.transport.connect(invite.code);
		} catch {
			throw closed();
		}
		const channel = new Channel(line);
		try {
			await greetHost(channel, {mode: "invite", key: invite.secret});
		} catch (e) {
			throw e.refused ? new ApiError(404, "not_found", "This invite is not valid any more. Ask the game master for a new link.") : new ApiError(502, "table_failed", e.message);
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

	/** One more character at a table where this player sits already. */
	async add (partyId, characterId) {
		const answer = await this.#admit(this.#open(partyId), partyId, characterId);
		return {party: answer.party};
	}

	/** Send the character to the table, and note what the table has. */
	async #admit (place, partyId, characterId, code) {
		const doc = await this.#own(characterId);
		if (doc.partyId && doc.partyId !== partyId) throw new ApiError(400, "invalid", "Character is already in another party");
		const mine = shared(doc.data);
		const answer = await this.#ask(place, "POST", "/table/join", {name: this.ledger.name, character: {id: doc.id, data: mine, summary: doc.summary}});
		const party = this.#checkParty(answer.party);
		if (partyId && party.id !== partyId) throw new ApiError(502, "table_failed", "The table answered for another party");
		await this.ledger.step(async () => {
			// A party of this browser with the same id would get mixed up with the one of the table.
			if (this.store.parties.get(party.id)) throw new ApiError(400, "invalid", "You are the game master of this party");
			const now = this.store.characters.get(characterId);
			if (!now) throw new ApiError(404, "not_found", "Character not found");
			const table = this.store.tables.get(party.id) || {id: party.id, characters: {}};
			// Else the game master of one party could take the place of another one.
			if (code && table.code && table.code !== code) throw new ApiError(400, "invalid", "This invite names a party that you know from another game master");
			await this.store.tables.put({...table, ...(code ? {code, user: String(answer.user), key: String(answer.key)} : {}), party, characters: {...table.characters, [characterId]: {version: answer.version, theirs: mine, mine}}});
			await this.store.characters.put({...now, partyId: party.id, version: now.version + 1});
		});
		return {...answer, party};
	}

	/** Leave with one character. Without a connection, only this browser forgets the party. */
	async leave (partyId, characterId) {
		const place = this.#lines.get(partyId);
		if (place?.state === "online") await this.#ask(place, "POST", `/api/parties/${partyId}/leave`, {characterId}).catch(e => {
			if (e.status !== 404 && e.status !== 503) throw e;
		});
		await this.#forget(partyId, characterId);
		return {ok: true};
	}

	/** Take one character out of the party here, or all of them. */
	async #forget (partyId, characterId = null) {
		const left = await this.ledger.step(async () => {
			const table = this.store.tables.get(partyId);
			if (!table) return 0;
			const characters = {...table.characters};
			for (const id of characterId ? [characterId] : Object.keys(characters)) {
				delete characters[id];
				const doc = this.store.characters.get(id);
				if (doc?.partyId === partyId) await this.store.characters.put({...doc, partyId: null, version: doc.version + 1});
				if (doc) this.live.publish(partyId, "character", {id, name: doc.data.name, summary: doc.summary, state: doc.data.state, look: {}, version: doc.version + 1});
			}
			const count = Object.keys(characters).length;
			if (count) await this.store.tables.put({...table, characters});
			else {
				await this.store.tables.delete(partyId);
				this.live.publish(partyId, "party", {deleted: true});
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
		const place = {channel: null, asked: new Map(), state: "connecting", failures: old?.failures || 0, timer: null};
		this.#lines.set(partyId, place);
		this.onState(partyId);
		try {
			const table = await this.ledger.step(() => this.store.tables.get(partyId));
			if (!table) return void this.#lines.delete(partyId);
			const channel = new Channel(await this.transport.connect(table.code));
			await greetHost(channel, {mode: "player", user: table.user, key: table.key});
			if (this.#lines.get(partyId) !== place) return channel.close();
			Object.assign(place, {channel, state: "online", failures: 0});
			this.#listen(partyId, place);
			await this.#catchUp(partyId, place);
		} catch (e) {
			// Somebody else can answer "refused" too, so the player decides whether to leave.
			this.#retry(partyId, place, e.refused ? "refused" : "offline");
		}
	}

	#retry (partyId, place, state) {
		if (this.#lines.get(partyId) !== place || place.timer) return;
		place.state = state;
		place.timer = setTimeout(() => this.#connect(partyId), RETRY[Math.min(place.failures++, RETRY.length - 1)] * 1000);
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
			else if (message.t === "gone") this.#forget(partyId).catch(console.error);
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

	#ask (place, method, path, body) {
		return new Promise((resolve, reject) => {
			const n = ++this.#count;
			const end = fn => value => {
				clearTimeout(timer);
				place.asked.delete(n);
				fn(value);
			};
			const timer = setTimeout(end(() => reject(closed())), ANSWER_MS);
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
			if (method === "GET" && path === base) return {party: (await this.#table(partyId)).party};
			const view = method === "GET" && (await this.#table(partyId)).views?.[path.slice(base.length)];
			if (view) return view;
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
				return body.version === undefined ? body : {...body, version: body.version === this.store.characters.get(characterId)?.version ? known.version : -1};
			});
		}
		const answer = await this.#ask(place, method, path, sent);
		if (method === "GET" && path === base) return {party: await this.#keepParty(partyId, answer.party)};
		if (method === "GET" && VIEWS.includes(path.slice(base.length))) await this.#keepView(partyId, path.slice(base.length), answer);
		if (treasury) {
			await this.sync(partyId, characterId);
			return {...answer, character: undefined};
		}
		return answer;
	}

	/** Read a character of another player at the table. */
	async character (partyId, id) {
		return this.#ask(this.#open(partyId), "GET", `/api/characters/${id}`);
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
		return {id: newId(), at: new Date().toISOString(), label: body.label || null, kind: body.kind || "other", characterId: body.characterId || null, characterName: null, result, local: true};
	}

	/** The pages read these fields without a check, so a wrong answer of the table ends here. */
	#checkParty (party) {
		try {
			return this.#readParty(party);
		} catch (e) {
			if (e instanceof ApiError) throw e;
			throw new ApiError(502, "table_failed", `The table sent an answer that this app does not understand: ${e.message}`);
		}
	}

	#readParty (party) {
		const text = v => typeof v === "string";
		const good = party && /^[A-Za-z0-9_-]{8,64}$/.test(party.id) && text(party.name) && text(party.dm) && ["2014", "2024"].includes(party.ruleset) && Array.isArray(party.members)
			&& party.members.every(m => m && text(m.characterId) && text(m.name) && text(m.player)) && Array.isArray(party.myCharacters)
			&& ["all", "whitelist", "blacklist"].includes(party.sourcePolicy?.mode) && Array.isArray(party.sourcePolicy.list) && party.sourcePolicy.list.every(text);
		if (!good) throw new ApiError(502, "table_failed", "The table sent an answer that this app does not understand");
		const members = party.members.map(m => ({
			characterId: m.characterId, userId: String(m.userId), player: m.player.slice(0, 80), name: m.name.slice(0, 200), version: Number(m.version) || 0,
			summary: validateSummary(m.summary), state: validateState(m.state), avatar: cleanAvatar(m.avatar), crest: cleanCrest(m.crest),
			picture: PICTURES.includes(m.picture) ? m.picture : null, portrait: MARK_RE.test(m.portrait) ? m.portrait : false,
			level: levelOf(m.level) ?? 0, granted: levelOf(m.granted),
		}));
		return {...party, members, leveling: parseLeveling(party.leveling), role: "member"};
	}

	async #table (partyId) {
		const table = await this.ledger.step(() => this.store.tables.get(partyId));
		if (!table) throw new ApiError(404, "not_found", "Party not found");
		return table;
	}

	async #keepParty (partyId, answer) {
		const party = this.#checkParty(answer);
		if (party.id !== partyId) throw new ApiError(502, "table_failed", "The table answered for another party");
		await this.ledger.step(async () => {
			const table = this.store.tables.get(partyId);
			if (table && JSON.stringify(table.party) !== JSON.stringify(party)) await this.store.tables.put({...table, party});
		});
		return party;
	}

	/** Load the parts once, so that every page of the party opens later without the table. */
	#keepViews (partyId, place) {
		return Promise.all(VIEWS.map(async view => this.#keepView(partyId, view, await this.#ask(place, "GET", `/api/parties/${partyId}${view}`))));
	}

	#keepView (partyId, view, answer) {
		return this.ledger.step(async () => {
			const table = this.store.tables.get(partyId);
			if (table && JSON.stringify(table.views?.[view]) !== JSON.stringify(answer)) await this.store.tables.put({...table, views: {...table.views, [view]: answer}});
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
			this.live.page(partyId, event, data);
		} catch { /* the party is gone in the meantime */ }
	}

	// ----------------------------------------------------------------------------------------------
	// The two copies of a character

	async #catchUp (partyId, place) {
		await this.#keepParty(partyId, (await this.#ask(place, "GET", `/api/parties/${partyId}`)).party);
		await this.#keepViews(partyId, place);
		for (const id of Object.keys((await this.#table(partyId)).characters)) await this.sync(partyId, id);
		this.live.page(partyId, "party", {reload: true});
	}

	#plan (partyId, characterId) {
		clearTimeout(this.#timers.get(characterId));
		this.#timers.set(characterId, setTimeout(() => this.sync(partyId, characterId).catch(() => {}), SYNC_MS));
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
		const start = await this.ledger.step(() => ({doc: {...this.store.characters.get(characterId)}, known: this.store.tables.get(partyId)?.characters[characterId]}));
		if (!start.doc.id || !start.known) return;
		const {doc, known} = start;
		const now = Date.now();
		const changes = diffFields(known.mine, doc.data).filter(c => !isPrivateField(c.field)).map(c => ({...c, age: Math.max(0, now - (doc.times?.[c.field]?.[0] ?? now))}));
		const answer = await this.#ask(place, "PATCH", `/api/characters/${characterId}`, {sender: this.#sender, version: known.version, changes, summary: doc.summary});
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
			const news = diffFields(applyFields(known.theirs, changes), theirs).filter(c => FROM_TABLE.test(c.field) && !later.has(c.field));
			const next = news.length ? validateCharacter(applyFields(latest.data, news)) : latest.data;
			if (news.length) {
				const saved = {...latest, data: next, times: stampChanges(latest.times, latest.data, next, {now}), version: latest.version + 1, updatedAt: new Date(now).toISOString()};
				await this.store.characters.put(saved);
				this.live.publish(partyId, "character", {id: characterId, name: next.name, summary: saved.summary, state: next.state, look: {}, version: saved.version});
			}
			await this.store.tables.put({...table, characters: {...table.characters, [characterId]: {version: answer.version, theirs, mine: shared(applyFields(doc.data, news))}}});
		});
	}
}
