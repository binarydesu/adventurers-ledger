// The table of the DM: it waits for players and answers their requests with the API of this browser. The API
// knows each player as a normal user, so its checks for members and DMs also count here. A party is open for
// players while `party.table.open` is set and a page of the Ledger runs in this browser.
import {HttpError} from "../../../../server/http.js";
import {newId} from "../../../../server/store.js";
import {makeSourceFilter} from "../../../../shared/engine/sources.js";
import {cleanName} from "./ledger.js";
import {Budget, Channel, greetClient, randomCode, randomHex} from "./channel.js";
import {LOCAL_USER} from "./db.js";
import {packInvite} from "./invite.js";
import {sameText} from "./sha256.js";

/** Lines without a proof, lines with an invite that did not join yet, and lines of one player. The oldest one goes first. */
const MAX_STRANGERS = 20;
const MAX_NEW = 10;
const MAX_LINES_OF_PLAYER = 4;
const MAX_WAITING = 40;
const JOIN_MS = 60_000;
const RETRY_MS = 15_000;
const SILENCE_MS = 60_000;
const GRACE_MS = 500;
/** A homebrew file goes to a player in parts of this length. */
const BREW_PART = 500_000;

/** What a player may ask for. Inside a party, the API decides by the role of the user. */
const isAllowed = (partyId, method, pathname) => {
	if (pathname === `/api/parties/${partyId}` || pathname.startsWith(`/api/parties/${partyId}/`)) return true;
	return ["GET", "PATCH"].includes(method) && /^\/api\/characters\/[A-Za-z0-9_-]{8,64}(\/portrait)?$/.test(pathname);
};

export class TableHost {
	#places = new Map(); // partyId -> {code, stop, lines: Set, strangers: Set, state}

	constructor ({ledger, live, transport, sharing = null, homebrew = async () => [], onState = () => {}}) {
		Object.assign(this, {ledger, live, transport, sharing, homebrew, onState});
		live.listen(e => {
			// Another tab opened or closed the table, or deleted the party.
			if (e.userId === LOCAL_USER && (e.event === "hosting" || (e.event === "party" && e.data.deleted))) this.refresh().catch(console.error);
			this.#forward(e);
		});
	}

	/** "off", "starting", "open", "elsewhere" (another tab has the table) or "error". */
	state (partyId) {
		const place = this.#places.get(partyId);
		// The ids of the players with a connection.
		const online = [...new Set([...(place?.lines || [])].filter(l => l.known).map(l => l.player.id))];
		return {state: place?.state || "off", players: online.length, online};
	}

	/** Open or close the tables as the documents say. */
	async refresh () {
		const open = await this.ledger.step(() => new Map(this.ledger.store.parties.all().filter(p => p.table?.open).map(p => [p.id, p.table.code])));
		for (const [id, place] of this.#places) if (open.get(id) !== place.code) this.#close(id);
		for (const [id, code] of open) if (!this.#places.has(id)) this.#open(id, code);
	}

	close () {
		for (const id of [...this.#places.keys()]) this.#close(id);
	}

	/** Open the party for players, or close it. The first time makes its address and the secret of the invite. */
	async setOpen (partyId, open) {
		await this.ledger.step(async () => {
			const party = this.#party(partyId);
			party.table = {...party.table, code: party.table?.code || randomCode(), secret: party.table?.secret || randomCode(), open: Boolean(open)};
			await this.#keep(party);
		});
		await this.refresh();
		this.live.tabs(partyId, "hosting");
	}

	/**
	 * A new secret for the invite. The players at the table keep their own keys. With `address`, the table also moves to
	 * another address, because somebody else uses the old one. Then every player needs the new link once.
	 */
	async renew (partyId, {address = false} = {}) {
		await this.ledger.step(async () => {
			const party = this.#party(partyId);
			if (party.table) party.table = {...party.table, secret: randomCode(), ...(address ? {code: randomCode()} : {})};
			await this.#keep(party);
		});
		await this.refresh();
		this.live.tabs(partyId, "hosting");
	}

	/** Whether players may take over the rules data and the homebrew of this browser. */
	async setShare (partyId, share) {
		await this.ledger.step(async () => {
			const party = this.#party(partyId);
			if (party.table) party.table = {...party.table, share};
			await this.#keep(party);
		});
		this.live.tabs(partyId, "hosting");
	}

	/** {on, kind}, or null when there is nothing to share. The kind says what a player gets (hosted-source.js). */
	shares (partyId) {
		return this.sharing && this.ledger.step(() => ({on: this.#party(partyId).table?.share !== false, kind: this.sharing.kind()}));
	}

	/** The code of the invite link, or null before the first opening. */
	invite (partyId) {
		return this.ledger.step(() => {
			const {table} = this.#party(partyId);
			return table ? `${table.code}.${table.secret}` : null;
		});
	}

	/** The same with a copy of the settings, so that players can prepare while the table is closed (invite.js). */
	async link (partyId) {
		const invite = await this.invite(partyId);
		if (!invite) return null;
		const brews = await this.homebrew().catch(() => []);
		const shares = await this.shares(partyId);
		const source = shares?.on ? await this.sharing.offer().catch(() => null) : null;
		return this.ledger.step(() => {
			const party = this.#party(partyId);
			return packInvite(invite, {party, dm: this.ledger.name, brews: brews.filter(makeSourceFilter(party.sourcePolicy)), repo: source?.repo, source});
		});
	}

	/** The table is not in a backup file, so the party does not get newer by it. */
	#keep (party) {
		return this.ledger.store.parties.put(party, {updatedAt: party.updatedAt || party.createdAt});
	}

	#party (partyId) {
		const party = this.ledger.store.parties.get(partyId);
		if (!party) throw new HttpError(404, "not_found", "Party not found");
		return party;
	}

	#set (partyId, state) {
		const place = this.#places.get(partyId);
		if (place) place.state = state;
		this.onState(partyId);
	}

	async #open (partyId, code) {
		const place = {code, stop: null, lines: new Set(), strangers: new Set(), state: "starting", retry: null};
		this.#places.set(partyId, place);
		this.#set(partyId, "starting");
		const again = error => {
			if (this.#places.get(partyId) !== place) return;
			for (const line of [...place.lines]) line.channel.close();
			this.#set(partyId, error?.type === "unavailable-id" ? "elsewhere" : "error");
			clearTimeout(place.retry);
			place.retry = setTimeout(() => {
				if (this.#places.get(partyId) === place) start();
			}, RETRY_MS);
		};
		const start = async () => {
			try {
				const stop = await this.transport.listen(code, {
					onLine: line => this.#greet(partyId, place, line), onOpen: () => this.#set(partyId, "open"), onEnd: again,
				});
				if (this.#places.get(partyId) === place) place.stop = stop;
				else stop();
			} catch (e) {
				again(e);
			}
		};
		await start();
	}

	#close (partyId) {
		const place = this.#places.get(partyId);
		this.#places.delete(partyId);
		clearTimeout(place.retry);
		// The last messages need a moment on the way.
		setTimeout(() => {
			for (const line of [...place.lines]) line.channel.close();
			place.stop?.();
		}, GRACE_MS);
		this.onState(partyId);
	}

	async #greet (partyId, place, line) {
		const channel = new Channel(line);
		place.strangers.add(channel);
		if (place.strangers.size > MAX_STRANGERS) [...place.strangers][0].close();
		let who;
		try {
			who = await greetClient(channel, (mode, user) => this.ledger.step(() => {
				const party = this.#party(partyId);
				if (!party.table?.open || party.table.code !== place.code) return null;
				return mode === "invite" ? party.table.secret : party.players?.find(p => p.id === user)?.key;
			}));
		} catch {
			return;
		} finally {
			place.strangers.delete(channel);
		}
		const known = who.mode === "player";
		// `known`: a player of the party. `gone`: the player left or was removed, and this line is of no use any more.
		const guest = {
			channel, waiting: 0, heard: Date.now(), requests: new Budget(120, 5), known, gone: false, secret: known ? null : who.key,
			player: known ? {id: who.user, key: who.key} : {id: newId(), key: randomHex(32)},
		};
		const alike = [...place.lines].filter(l => (known ? l.player.id === who.user : !l.known));
		if (alike.length >= (known ? MAX_LINES_OF_PLAYER : MAX_NEW)) alike[0].channel.close();
		place.lines.add(guest);
		/** A guest with the invite has some time to join. Each part of the homebrew starts it again, because a slow line needs longer. */
		guest.waitForJoin = () => {
			clearTimeout(guest.joinTimer);
			if (!guest.known) guest.joinTimer = setTimeout(() => guest.known || channel.close(), JOIN_MS);
		};
		guest.waitForJoin();
		const timer = setInterval(() => {
			if (Date.now() - guest.heard > SILENCE_MS) channel.close();
		}, SILENCE_MS / 2);
		channel.listen(message => this.#answer(partyId, guest, message), () => {
			clearInterval(timer);
			clearTimeout(guest.joinTimer);
			place.lines.delete(guest);
			this.onState(partyId);
		});
		this.onState(partyId);
	}

	async #answer (partyId, guest, message) {
		guest.heard = Date.now();
		if (message.t === "ping") return guest.channel.send({t: "pong"});
		if (message.t !== "request" || typeof message.n !== "number") return guest.channel.close();
		// A player who sends faster than this browser can answer would fill its memory.
		if (guest.waiting >= MAX_WAITING) return guest.channel.close();
		// Before the step, because a refused step makes the store read all documents again.
		if (!guest.requests.take(1)) return guest.channel.send({t: "answer", n: message.n, status: 429, error: "rate_limited", message: "Too many requests"});
		guest.waiting++;
		try {
			guest.channel.send({t: "answer", n: message.n, body: await this.#run(partyId, guest, message)});
		} catch (e) {
			guest.channel.send({t: "answer", n: message.n, status: e.status || 500, error: String(e.code || "error"), message: String(e.message)});
		} finally {
			guest.waiting--;
		}
	}

	async #run (partyId, guest, {method, path, body}) {
		const valid = typeof method === "string" && typeof path === "string" && path.length <= 500 && path.startsWith("/");
		if (!valid) throw new HttpError(400, "invalid", "Invalid request");
		if (guest.gone) throw new HttpError(403, "forbidden", "You are no longer in this party");
		/** The invite can have changed since the handshake. */
		const checkInvite = party => {
			if (!party.table?.open || !sameText(party.table.secret, guest.secret)) throw new HttpError(403, "forbidden", "This invite is not valid any more");
		};
		const player = () => {
			const found = this.#party(partyId).players?.find(p => p.id === guest.player.id);
			if (!found) throw new HttpError(403, "forbidden", "You are no longer in this party");
			return found;
		};
		if (method === "POST" && path === "/table/name" && guest.known) {
			await this.ledger.step(() => {
				const name = cleanName(body?.name, "Player");
				const party = this.#party(partyId);
				if (player().name === name) return undefined;
				party.players = party.players.map(p => (p.id === guest.player.id ? {...p, name} : p));
				this.live.publish(partyId, "party", {reload: true});
				return this.ledger.store.parties.put(party);
			});
			return {ok: true};
		}
		if (method === "POST" && path === "/table/join") {
			const name = cleanName(body?.name, "Player");
			const res = await this.ledger.step(() => {
				const party = this.#party(partyId);
				if (guest.gone) throw new HttpError(403, "forbidden", "You are no longer in this party");
				// The players can have changed since the handshake: the DM removed one.
				if (guest.known) player();
				else checkInvite(party);
				return this.ledger.admit(party, {id: guest.player.id, key: guest.player.key, name}, body?.character);
			});
			guest.known = true;
			this.onState(partyId);
			return {...res, user: guest.player.id, key: guest.player.key};
		}
		if (method === "POST" && path === "/table/party") {
			return this.ledger.step(() => {
				const party = this.#party(partyId);
				if (guest.known) player();
				else checkInvite(party);
				return {party: {id: party.id, name: party.name, ruleset: party.ruleset, sourcePolicy: party.sourcePolicy, variants: party.variants || null}};
			});
		}
		if (method === "POST" && (path === "/table/source" || path === "/table/homebrew")) {
			const on = this.sharing && await this.ledger.step(() => {
				const party = this.#party(partyId);
				if (guest.known) player();
				else checkInvite(party);
				return party.table?.share !== false;
			});
			if (!on) throw new HttpError(404, "not_found", "Not found");
			if (path === "/table/source") return {source: await this.sharing.offer()};
			const at = Number.isSafeInteger(body?.at) && body.at > 0 ? body.at : 0;
			const text = Number.isSafeInteger(body?.id) ? await this.sharing.brew(body.id) : null;
			if (text === null) throw new HttpError(404, "not_found", "Not found");
			guest.waitForJoin();
			return {text: text.slice(at, at + BREW_PART), size: text.length};
		}
		// The check and the API must see the same path, so dots and other hosts are gone before both.
		const {pathname, search} = new URL(path, "http://local.invalid");
		if (!guest.known || !isAllowed(partyId, method, pathname)) throw new HttpError(404, "not_found", "Not found");
		const user = () => ({id: player().id, username: player().name, role: "user"});
		if (method === "PATCH" && pathname.startsWith("/api/characters/")) {
			return this.ledger.step(() => this.ledger.saveCopy(user(), pathname.split("/").pop(), body));
		}
		return this.ledger.request(user, method, pathname + search, body);
	}

	/** Live events go to the lines of their user. */
	#forward ({partyId, event, data, userId}) {
		for (const guest of [...(this.#places.get(partyId)?.lines || [])]) {
			if (guest.player.id !== userId || !guest.known) continue;
			// The end of the party is the same for a player as the end of the membership.
			if (event !== "kick" && !(event === "party" && data.deleted)) guest.channel.send({t: "event", event, data});
			else {
				guest.channel.send({t: "gone"});
				guest.known = false;
				guest.gone = true;
				setTimeout(() => guest.channel.close(), GRACE_MS);
			}
		}
	}
}
