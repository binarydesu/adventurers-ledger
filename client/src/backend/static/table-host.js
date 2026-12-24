// The table of the game master: it waits for players and answers their requests with the API of this browser. The API
// knows each player as a normal user, so its checks for members and game masters also count here. A party is open for
// players while `party.table.open` is set and a page of the Ledger runs in this browser.
import {HttpError} from "../../../../server/http.js";
import {newId} from "../../../../server/store.js";
import {cleanName} from "./ledger.js";
import {Channel, greetClient, randomCode, randomHex} from "./channel.js";

const MAX_LINES = 40;
const MAX_STRANGERS = 10;
const MAX_WAITING = 40;
const RETRY_MS = 15_000;
const SILENCE_MS = 60_000;
const GRACE_MS = 500;

/** What a player may ask for. Inside a party, the API decides by the role of the user. */
const isAllowed = (partyId, method, pathname) => {
	if (pathname === `/api/parties/${partyId}` || pathname.startsWith(`/api/parties/${partyId}/`)) return true;
	return ["GET", "PATCH"].includes(method) && /^\/api\/characters\/[A-Za-z0-9_-]{8,64}(\/portrait)?$/.test(pathname);
};

export class TableHost {
	#places = new Map(); // partyId -> {code, stop, lines: Set, strangers, state}

	constructor ({ledger, live, transport, onState = () => {}}) {
		Object.assign(this, {ledger, live, transport, onState});
		live.listen(e => this.#forward(e));
	}

	/** "off", "starting", "open", "elsewhere" (another tab has the table) or "error". */
	state (partyId) {
		const place = this.#places.get(partyId);
		return place ? {state: place.state, players: new Set([...place.lines].map(l => l.player.id)).size} : {state: "off", players: 0};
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
			party.table = {code: party.table?.code || randomCode(), secret: party.table?.secret || randomCode(), open: Boolean(open)};
			await this.ledger.store.parties.put(party);
		});
		await this.refresh();
	}

	/** A new secret for the invite. The players at the table keep their own keys. */
	renew (partyId) {
		return this.ledger.step(async () => {
			const party = this.#party(partyId);
			if (party.table) party.table = {...party.table, secret: randomCode()};
			await this.ledger.store.parties.put(party);
		});
	}

	/** The code of the invite link, or null before the first opening. */
	invite (partyId) {
		return this.ledger.step(() => {
			const {table} = this.#party(partyId);
			return table ? `${table.code}.${table.secret}` : null;
		});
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
		const place = {code, stop: null, lines: new Set(), strangers: 0, state: "starting", retry: null};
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
				const stop = await this.transport.listen(code, {onLine: line => this.#greet(partyId, place, line), onOpen: () => this.#set(partyId, "open"), onEnd: again});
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
		if (place.strangers >= MAX_STRANGERS || place.lines.size >= MAX_LINES) return channel.close();
		place.strangers++;
		let who;
		try {
			who = await greetClient(channel, (mode, user) => this.ledger.step(() => {
				const party = this.#party(partyId);
				return mode === "invite" ? party.table?.secret : party.players?.find(p => p.id === user)?.key;
			}));
		} catch {
			return;
		} finally {
			place.strangers--;
		}
		const guest = {channel, waiting: 0, heard: Date.now(), player: who.mode === "player" ? {id: who.user, key: who.key} : {id: newId(), key: randomHex(32)}, known: who.mode === "player"};
		place.lines.add(guest);
		const timer = setInterval(() => {
			if (Date.now() - guest.heard > SILENCE_MS) channel.close();
		}, SILENCE_MS / 2);
		channel.listen(message => this.#answer(partyId, guest, message), () => {
			clearInterval(timer);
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
		if (typeof method !== "string" || typeof path !== "string" || path.length > 500 || !path.startsWith("/")) throw new HttpError(400, "invalid", "Invalid request");
		if (method === "POST" && path === "/table/join") {
			const name = cleanName(body?.name, "Player");
			const res = await this.ledger.step(() => {
				const party = this.#party(partyId);
				const known = party.players?.find(p => p.id === guest.player.id);
				// The key of a known player can be gone since the handshake: the game master removed the player.
				if (guest.known && !known) throw new HttpError(403, "forbidden", "You are no longer in this party");
				return this.ledger.admit(party, known || {id: guest.player.id, key: guest.player.key, name}, body?.character);
			});
			guest.known = true;
			return {...res, user: guest.player.id, key: guest.player.key};
		}
		// The check and the API must see the same path, so dots and other hosts are gone before both.
		const {pathname, search} = new URL(path, "http://local.invalid");
		if (!guest.known || !isAllowed(partyId, method, pathname)) throw new HttpError(404, "not_found", "Not found");
		return this.ledger.request(() => {
			const player = this.#party(partyId).players?.find(p => p.id === guest.player.id);
			if (!player) throw new HttpError(403, "forbidden", "You are no longer in this party");
			return {id: player.id, username: player.name, role: "user"};
		}, method, pathname + search, body);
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
				setTimeout(() => guest.channel.close(), GRACE_MS);
			}
		}
	}
}
