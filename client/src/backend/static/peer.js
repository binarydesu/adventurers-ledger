// Direct connections between two browsers, with the PeerJS library in "lib/peerjs.js" beside the page. A 5etools
// site has this file for its initiative tracker. The public broker of PeerJS only helps the browsers to find each other.
// This file knows nothing of the Ledger.
import {fingerprintsOf} from "./channel.js";

const PREFIX = "ledger-";
const OPEN_MS = 20_000;
/** A direct connection that works is there in this time in most networks. Else a new one tries it again. */
const FIRST_TRY_MS = 6000;
/** The broker answers in a second or two. After this time, the DM reads that the table cannot open. */
const BROKER_MS = 10_000;
/** The errors of PeerJS that are about the way to the broker, and not about the other browser. */
const BROKER_ERRORS = new Set(["network", "server-error", "socket-error", "socket-closed"]);
let library = null;

/** The library loads only when somebody opens or joins a table. */
function loadLibrary (site) {
	if (globalThis.Peer) return Promise.resolve();
	library ||= new Promise((resolve, reject) => {
		const script = document.createElement("script");
		script.src = new URL(import.meta.env.PEERJS_FILE, site).href;
		script.onload = () => (globalThis.Peer ? resolve() : reject(new Error("PeerJS is missing")));
		script.onerror = () => reject(Object.assign(new Error("This site has no file lib/peerjs.js"), {type: "library"}));
		document.head.append(script);
	}).catch(e => {
		library = null;
		throw e;
	});
	return library;
}

/** One connection in the form that channel.js needs. */
function lineOf (conn) {
	const line = {
		onText: null, onClose: null,
		send: text => conn.send(text),
		close: () => conn.close(),
		fingerprints: () => ({
			local: fingerprintsOf(conn.peerConnection?.localDescription?.sdp), remote: fingerprintsOf(conn.peerConnection?.remoteDescription?.sdp),
		}),
	};
	conn.on("data", data => line.onText?.(data));
	conn.on("close", () => line.onClose?.());
	conn.on("error", () => line.onClose?.());
	// PeerJS does not always say that a connection is gone, for example after the other browser crashed.
	conn.peerConnection?.addEventListener("connectionstatechange", () => {
		if (["failed", "closed"].includes(conn.peerConnection?.connectionState)) line.onClose?.();
	});
	return line;
}

/** The error of PeerJS when the browser found no way. PeerJS then lets go of the WebRTC connection. */
const GAVE_UP = "negotiation-failed";

/**
 * Why no connection came: "broker" when the broker does not answer, and "blocked" when the browser of the DM answered
 * over the broker, but no direct way between the two opened. Undefined when there is no table, or nobody knows.
 */
function reasonOf (error, hasBroker, conn) {
	if (BROKER_ERRORS.has(error.type) || (!error.type && !hasBroker)) return "broker";
	return conn?.peerConnection?.remoteDescription ? "blocked" : undefined;
}

/** An error of this function has a `reason`, see reasonOf. */
function connectOnce (id, ms) {
	const peer = new globalThis.Peer();
	let conn = null;
	let hasBroker = false;
	return new Promise((resolve, reject) => {
		let settled = false;
		const fail = e => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			e.reason ||= reasonOf(e, hasBroker, conn);
			peer.destroy();
			reject(e);
		};
		const timer = setTimeout(() => fail(new Error("No answer")), ms);
		peer.on("error", fail);
		peer.on("open", () => {
			hasBroker = true;
			conn = peer.connect(PREFIX + id, {serialization: "raw", reliable: true});
			const line = lineOf(conn);
			const close = line.close;
			line.close = () => {
				close();
				peer.destroy();
			};
			// The callers know only the types of the broker, so this error has no type.
			conn.on("error", e => e.type === GAVE_UP && fail(Object.assign(new Error("No direct way"), {reason: "blocked"})));
			conn.on("open", () => {
				settled = true;
				clearTimeout(timer);
				// The broker has done its part.
				peer.disconnect();
				resolve(line);
			});
		});
	});
}

export function createTransport (site) {
	return {
		/** Wait for players under the id. `onEnd(error)` says that the place is lost. Returns a function that ends it. */
		async listen (id, {onLine, onOpen, onEnd}) {
			await loadLibrary(site);
			const peer = new globalThis.Peer(PREFIX + id);
			let ended = false;
			const end = error => {
				if (ended) return;
				ended = true;
				clearTimeout(brokerTimer);
				peer.destroy();
				onEnd(error);
			};
			const brokerTimer = setTimeout(() => end(new Error("The broker does not answer")), BROKER_MS);
			peer.on("open", () => {
				clearTimeout(brokerTimer);
				onOpen();
			});
			peer.on("connection", conn => {
				// Only plain texts. The other formats of PeerJS collect and unpack data before anybody checks who sent it.
				if (conn.serialization !== "raw") return void conn.close();
				const line = lineOf(conn);
				const timer = setTimeout(() => conn.close(), OPEN_MS);
				conn.on("open", () => {
					clearTimeout(timer);
					onLine(line);
				});
			});
			// The broker is gone, but the players stay connected. New ones need the broker again.
			peer.on("disconnected", () => setTimeout(() => !peer.destroyed && peer.disconnected && peer.reconnect(), 3000));
			peer.on("error", e => {
				// Without the broker, the players at the table stay. PeerJS destroys itself when it cannot start at all.
				if (e.type === "unavailable-id") end(e);
				else setTimeout(() => peer.destroyed && end(e), 0);
			});
			return () => {
				ended = true;
				clearTimeout(brokerTimer);
				peer.destroy();
			};
		},

		/**
		 * Connect to the table with the id. A browser can fail to set up one connection, and the next one works. With `once`,
		 * there is no second try: for a caller that has a good answer without the table and does not let the user wait.
		 */
		async connect (id, {once = false} = {}) {
			await loadLibrary(site);
			return connectOnce(id, FIRST_TRY_MS).catch(e => {
				// Every other type is an answer of the broker, for example that nobody has this id.
				if (once || (e.type && e.type !== "webrtc")) throw e;
				return connectOnce(id, OPEN_MS);
			});
		},
	};
}
