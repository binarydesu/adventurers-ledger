// Two or more static editions in one process, for tests: each has its own database in memory, and a stand-in for the
// broker and the direct connections joins them.
import assert from "node:assert/strict";
import {newCharacter} from "../../shared/character.js";
import {diffFields} from "../../shared/character-fields.js";
import {HttpError} from "../../server/http.js";
import {ApiError} from "../../client/src/lib/api-error.js";
import {Channel, greetHost} from "../../client/src/backend/static/channel.js";
import {LedgerApp} from "../../client/src/backend/static/app.js";
import {MemoryDb} from "../../client/src/backend/static/db.js";

/** The broker: `between(line pair)` can stand in the middle of a connection. */
export class FakeNet {
	constructor () {
		this.places = new Map();
		this.count = 0;
		this.sent = []; // from a player to the DM
		this.answered = []; // from the DM to a player
		this.lines = []; // the side of the player of each connection
	}

	pair (prints = null) {
		const n = ++this.count;
		const [p, h] = prints || [`print-player-${n}`, `print-host-${n}`];
		const make = (local, remote) => ({onText: null, onClose: null, closed: false, other: null, fingerprints: () => ({local, remote}), send (text) {
			setImmediate(() => !this.other.closed && this.other.onText?.(text));
		}, close () {
			if (this.closed) return;
			this.closed = true;
			setImmediate(() => {
				this.onClose?.();
				this.other.close();
			});
		}});
		const a = make(p, h);
		const b = make(h, p);
		a.other = b;
		b.other = a;
		this.lines.push(a);
		for (const [side, log] of [[a, this.sent], [b, this.answered]]) {
			const {send} = side;
			side.send = text => {
				log.push(text);
				send.call(side, text);
			};
		}
		return [a, b];
	}

	transport () {
		return {
			listen: async (id, {onLine, onOpen, onEnd}) => {
				if (this.places.has(id)) {
					setImmediate(() => onEnd({type: "unavailable-id"}));
					return () => {};
				}
				this.places.set(id, onLine);
				setImmediate(onOpen);
				return () => this.places.get(id) === onLine && this.places.delete(id);
			},
			connect: async id => {
				const onLine = this.places.get(id);
				if (!onLine) throw new Error("peer-unavailable");
				const [a, b] = this.pair();
				setImmediate(() => onLine(b));
				return a;
			},
		};
	}
}

export function makeApp (net, {db = new MemoryDb(), compendium = async () => null, channel = null, sharing = null, homebrew} = {}) {
	const app = new LedgerApp({db, transport: net.transport(), compendium, siteUrl: "https://site.example/", channel, sharing, homebrew});
	app.tables.retryAfter = [0.05]; // seconds: a test does not wait as long as a player does
	return Object.assign(app, {db, api: (method, path, body) => app.request(method, path, body === undefined ? undefined : structuredClone(body))});
}

export async function until (check, what = "the condition", ms = 5000) {
	const end = Date.now() + ms;
	for (;;) {
		const value = await check();
		if (value) return value;
		if (Date.now() > end) throw new Error(`Timeout: ${what}`);
		await new Promise(resolve => setTimeout(resolve, 10));
	}
}

export const fails = (promise, status) => assert.rejects(promise, e => e instanceof ApiError && e.status === status);
export const create = async (app, name, more = {}) => (await app.api("POST", "/api/characters", {data: {...newCharacter({name}), ...more}, summary: {level: 1, hpMax: 10}})).character;
export const load = async (app, id) => (await app.api("GET", `/api/characters/${id}`)).character;
export async function change (app, id, fn) {
	const {data, version} = await load(app, id);
	const changes = diffFields(data, fn(structuredClone(data))).map(c => ({...c, age: 0}));
	return app.api("PATCH", `/api/characters/${id}`, {sender: "senderofthetest", version, changes});
}

/** A game master with an open party, and a player with a character in it. */
export async function table (t, {sharing = null} = {}) {
	const net = new FakeNet();
	const apps = [];
	const open = options => {
		const app = makeApp(net, options);
		apps.push(app);
		return app;
	};
	t.after(() => {
		for (const app of apps) app.close();
	});
	const gm = open({sharing});
	const player = open();
	await gm.api("PUT", "/api/local/name", {name: "Gandalf"});
	const {party} = await gm.api("POST", "/api/parties", {name: "Fellowship", ruleset: "2024"});
	const {invite} = await gm.api("POST", `/api/local/table/${party.id}`, {open: true});
	await until(async () => (await gm.api("GET", `/api/local/table/${party.id}`)).state === "open", "the open table");
	const hero = await create(player, "Frodo", {currency: {cp: 0, sp: 0, ep: 0, gp: 5, pp: 0}});
	await player.api("POST", "/api/parties/join", {code: `https://site.example/ledger.html#/join/${invite}`, characterId: hero.id, name: "Elijah"});
	return {net, open, gm, player, party, invite, hero, base: `/api/parties/${party.id}`};
}

/** The table of a DM with version 0.8.0: it does not know some fields. Returns a function that brings the DM up to date. */
export function olderTable (gm) {
	const {handle} = gm.ledger;
	const without = character => {
		const {modes: _m, spellEffects: _s, ...state} = character.data.state;
		return {...character, data: {...character.data, state}};
	};
	gm.ledger.handle = async function (user, method, path, body) {
		if (body?.changes?.some(c => /^state\.(modes|spellEffects)\//.test(c.field))) throw new HttpError(400, "invalid", "unknown field");
		if (body?.character?.data) body = {...body, character: without(body.character)};
		return handle.call(this, user, method, path, body);
	};
	return () => delete gm.ledger.handle;
}

/** The key of a player for the table, from the own database. */
export const keyOf = app => {
	const {code, user, key} = [...app.db.rows.values()].find(r => r.key.startsWith("tables/") && r.doc).doc;
	return {code, user, key};
};

/** A client that follows none of the rules of the app. `ask` gives the whole answer, `events` has the live events. */
export async function rawClient (net, code, hello) {
	const channel = new Channel(await net.transport().connect(code));
	await greetHost(channel, hello);
	const asked = new Map();
	const client = {channel, n: 0, onGone: null, events: [], ask: (method, path, body) => new Promise(resolve => {
		asked.set(++client.n, resolve);
		channel.send({t: "request", n: client.n, method, path, body});
	})};
	channel.listen(m => {
		if (m.t === "answer") asked.get(m.n)?.(m);
		else if (m.t === "event") client.events.push(m);
		else if (m.t === "gone") client.onGone?.();
	}, () => {
		for (const resolve of asked.values()) resolve({status: 0});
	});
	return client;
}
