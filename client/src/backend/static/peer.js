// Direct connections between two browsers, with the PeerJS library. The place of the app (`@place`) knows where it is.
// The public broker of PeerJS only helps the browsers to find each other. This file knows nothing of the Ledger.
import {fingerprintsOf} from "./channel.js";

const PREFIX = "ledger-";
const OPEN_MS = 20_000;

/** One connection in the form that channel.js needs. */
function lineOf (conn) {
	const line = {
		onText: null, onClose: null,
		send: text => conn.send(text),
		close: () => conn.close(),
		fingerprints: () => ({local: fingerprintsOf(conn.peerConnection?.localDescription?.sdp), remote: fingerprintsOf(conn.peerConnection?.remoteDescription?.sdp)}),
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

/** `loadPeer()` gives the class `Peer`. It runs only when somebody opens or joins a table. */
export function createTransport (loadPeer) {
	let library = null;
	const peerClass = () => {
		library ||= loadPeer().catch(e => {
			library = null;
			throw e;
		});
		return library;
	};
	return {
		/** Wait for players under the id. `onEnd(error)` says that the place is lost. Returns a function that ends it. */
		async listen (id, {onLine, onOpen, onEnd}) {
			const Peer = await peerClass();
			const peer = new Peer(PREFIX + id);
			let ended = false;
			const end = error => {
				if (ended) return;
				ended = true;
				peer.destroy();
				onEnd(error);
			};
			peer.on("open", onOpen);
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
				peer.destroy();
			};
		},

		/** Connect to the table with the id. */
		async connect (id) {
			const Peer = await peerClass();
			const peer = new Peer();
			return new Promise((resolve, reject) => {
				let settled = false;
				const fail = e => {
					if (settled) return;
					settled = true;
					clearTimeout(timer);
					peer.destroy();
					reject(e);
				};
				const timer = setTimeout(() => fail(new Error("No answer")), OPEN_MS);
				peer.on("error", fail);
				peer.on("open", () => {
					const conn = peer.connect(PREFIX + id, {serialization: "raw", reliable: true});
					const line = lineOf(conn);
					const close = line.close;
					line.close = () => {
						close();
						peer.destroy();
					};
					conn.on("open", () => {
						settled = true;
						clearTimeout(timer);
						// The broker has done its part.
						peer.disconnect();
						resolve(line);
					});
				});
			});
		},
	};
}
