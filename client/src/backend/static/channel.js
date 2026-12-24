// The talk between the browser of a player and the browser of the game master, over a direct connection.
//
// WebRTC encrypts the connection, but the two browsers find each other through a public broker, and whoever controls
// the broker could sit in between. So both sides prove that they know a common secret, and the proof covers the
// fingerprints of the encryption: a third party in between has other fingerprints, and the proof fails. The secret
// itself never goes over the line. For a new player it is the one of the invite link. Later it is the own key of the
// player, which only the game master and this player have.
import {parseJson} from "./http.js";
import {hmac, sameText} from "./sha256.js";

const PROTOCOL = "ledger-table-1";
const FRAME = 12_000;
const MAX_STRANGER = 4096;
const MAX_MESSAGE = 4 * 1024 * 1024;
const MAX_VALUES = 200_000;
/** A short frame costs as much as this number of characters. */
const MIN_COST = 500;
const HELLO_MS = 15_000;
const NONCE_RE = /^[0-9a-f]{32}$/;
const PROOF_RE = /^[0-9a-f]{64}$/;

export const randomHex = (bytes = 16) => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(bytes)), b => b.toString(16).padStart(2, "0")).join("");

/** 128 random bits as 26 letters and digits, for ids and secrets that a person may have to copy. */
export function randomCode () {
	const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
	return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(26)), b => letters[b & 31]).join("");
}

/** The fingerprints of one side of a WebRTC connection, as one text. Empty when a line is not clear. */
export function fingerprintsOf (sdp) {
	const list = [...String(sdp || "").matchAll(/^a=fingerprint:\s*(\S+)\s+(\S+)\s*$/gim)].map(m => `${m[1]} ${m[2]}`.toLowerCase());
	if (list.length !== (String(sdp || "").match(/a=fingerprint/gi) || []).length) return "";
	return [...new Set(list)].sort().join(",");
}

/** Something that fills up again over time, such as the number of requests that one player may send. */
export class Budget {
	constructor (size, perSecond, now = Date.now) {
		Object.assign(this, {size, perSecond, now, left: size, at: now()});
	}

	/** False when there is not enough left. */
	take (n) {
		const at = this.now();
		this.left = Math.min(this.size, this.left + (at - this.at) / 1000 * this.perSecond);
		this.at = at;
		if (n > this.left) return false;
		this.left -= n;
		return true;
	}
}

/** Whether the JSON text has so many values that reading it would block the page. */
function hasTooManyValues (text) {
	if (text.length <= MAX_VALUES) return false;
	let n = 0;
	for (let i = 0; i < text.length; ++i) {
		const c = text.charCodeAt(i);
		if ((c === 44 || c === 91 || c === 123) && ++n > MAX_VALUES) return true; // , [ {
	}
	return false;
}

/**
 * Sends and receives JSON messages over `line`: {send(text), close(), onText, onClose, fingerprints()}. A long message
 * goes in several parts, because a data channel has a limit for each of them.
 */
export class Channel {
	#parts = [];
	#size = 0;
	#limit = MAX_STRANGER;
	#waiting = [];
	#budget = null;
	#until = Date.now() + HELLO_MS;

	constructor (line) {
		this.line = line;
		this.closed = false;
		this.onMessage = null;
		this.onClose = null;
		line.onText = text => this.#receive(text);
		line.onClose = () => this.close();
	}

	/** The other side has proved who it is, so its messages may be long. `budget` counts the characters that it sends. */
	trust (budget) {
		this.#limit = MAX_MESSAGE;
		this.#size = 0;
		this.#budget = budget;
	}

	send (message) {
		if (this.closed) return;
		const text = JSON.stringify(message);
		try {
			for (let at = 0; ;) {
				let end = Math.min(text.length, at + FRAME);
				// A character of two code units must stay in one part.
				if (end < text.length && /[\ud800-\udbff]/.test(text[end - 1])) end--;
				this.line.send(`${end === text.length ? "1" : "0"}${text.slice(at, end)}`);
				if (end === text.length) return;
				at = end;
			}
		} catch {
			this.close();
		}
	}

	#receive (text) {
		if (this.closed) return;
		if (typeof text !== "string" || (this.#size += text.length) > this.#limit) return this.close();
		if (this.#budget && !this.#budget.take(Math.max(text.length, MIN_COST))) return this.close();
		this.#parts.push(text.slice(1));
		if (text[0] === "0") return;
		const whole = this.#parts.join("");
		this.#parts = [];
		// Before the proof, the limit is for all messages together.
		if (this.#budget) this.#size = 0;
		let message;
		try {
			if (hasTooManyValues(whole)) return this.close();
			message = parseJson(whole);
		} catch {
			return this.close();
		}
		if (message === null || typeof message !== "object" || Array.isArray(message)) return this.close();
		if (this.onMessage) this.onMessage(message);
		else if (this.#waiting.push(message) > 5) this.close();
	}

	/** All messages after the handshake. */
	listen (onMessage, onClose) {
		this.onClose = onClose;
		this.onMessage = onMessage;
		if (this.closed) return onClose();
		for (const message of this.#waiting.splice(0)) onMessage(message);
	}

	/** The next message of the handshake. The whole handshake has one time limit. */
	next (type) {
		return new Promise((resolve, reject) => {
			const end = fn => value => {
				clearTimeout(timer);
				this.onMessage = null;
				this.onClose = null;
				fn(value);
			};
			const timer = setTimeout(() => {
				end(reject)(new Error("No answer"));
				this.close();
			}, Math.max(0, this.#until - Date.now()));
			const take = message => {
				if (message.t === type) return end(resolve)(message);
				end(reject)(Object.assign(new Error("Refused"), {refused: message.t === "refused"}));
				this.close();
			};
			this.onClose = end(() => reject(new Error("The connection ended")));
			if (this.closed) return this.onClose();
			this.onMessage = take;
			if (this.#waiting.length) take(this.#waiting.shift());
		});
	}

	close () {
		if (this.closed) return;
		this.closed = true;
		this.line.close();
		this.onClose?.();
	}
}

/** What both sides sign. The role keeps one side from sending the proof of the other one back. */
function proofOf (key, role, {mode, user, client, host, clientPrint, hostPrint}) {
	if (!clientPrint || !hostPrint) throw new Error("The connection has no fingerprint");
	return hmac(key, [PROTOCOL, role, mode, user, client, host, clientPrint, hostPrint].join("\n"));
}

/** The side of the player. `mode` is "invite" with the secret of the link, or "player" with the own key. */
export async function greetHost (channel, {mode, user = "", key}) {
	const client = randomHex();
	channel.send({t: "hello", v: PROTOCOL, mode, user, nonce: client});
	const hello = await channel.next("challenge");
	const prints = channel.line.fingerprints();
	const facts = {mode, user, client, host: hello.nonce, clientPrint: prints.local, hostPrint: prints.remote};
	// First the host proves itself: nobody else may get the character of the player.
	if (!NONCE_RE.test(hello.nonce) || !PROOF_RE.test(hello.proof) || !sameText(hello.proof, proofOf(key, "host", facts))) {
		channel.close();
		throw Object.assign(new Error("The other side has another secret"), {refused: true});
	}
	// The pictures of all other players can come at once.
	channel.trust(new Budget(24e6, 500e3));
	channel.send({t: "proof", proof: proofOf(key, "client", facts)});
	await channel.next("ready");
}

/** The side of the game master. `keyFor(mode, user)` gives the secret, or null. Returns {mode, user} of a player with a proof. */
export async function greetClient (channel, keyFor) {
	const refuse = () => {
		channel.send({t: "refused"});
		// The message needs a moment on the way.
		setTimeout(() => channel.close(), 500);
		throw new Error("Refused");
	};
	const hello = await channel.next("hello");
	const {mode, user, nonce: client} = hello;
	if (hello.v !== PROTOCOL || !["invite", "player"].includes(mode) || typeof user !== "string" || user.length > 64 || !NONCE_RE.test(client)) return refuse();
	const key = await keyFor(mode, user);
	if (!key) return refuse();
	const host = randomHex();
	const prints = channel.line.fingerprints();
	const facts = {mode, user, client, host, clientPrint: prints.remote, hostPrint: prints.local};
	channel.send({t: "challenge", nonce: host, proof: proofOf(key, "host", facts)});
	const {proof} = await channel.next("proof");
	if (!PROOF_RE.test(proof) || !sameText(proof, proofOf(key, "client", facts))) return refuse();
	channel.trust(new Budget(8e6, 100e3));
	channel.send({t: "ready"});
	return {mode, user, key};
}
