// Stands in for lib/peerjs.js of a 5etools site in the browser tests. It has the part of PeerJS that the Ledger uses,
// with real WebRTC connections. Its broker is the test server, so the tests need no internet.
(() => {
	/** What the connections of this page did, for the message of a failed test: ["minute:second what", ...]. */
	const log = globalThis.peerLog = [];
	const note = (...what) => log.push(`${new Date().toISOString().slice(14, 23)} ${what.join(" ")}`);

	class Emitter {
		constructor () {
			this.handlers = {};
		}

		on (name, fn) {
			(this.handlers[name] ||= []).push(fn);
		}

		emit (name, value) {
			if (name !== "data") note(this.label, name, value?.message || "");
			for (const fn of this.handlers[name] || []) fn(value);
		}
	}

	class Connection extends Emitter {
		constructor (peer, other, id, serialization) {
			super();
			Object.assign(this, {peer, other, id, serialization, early: [], queue: Promise.resolve(), peerConnection: new RTCPeerConnection()});
			this.label = `connection ${id.slice(0, 4)} of ${peer.id.slice(0, 12)} to ${other.slice(0, 12)}:`;
			for (const state of ["iceGatheringState", "connectionState"]) {
				this.peerConnection.addEventListener(`${state.toLowerCase()}change`, () => note(this.label, state, this.peerConnection[state]));
			}
			this.peerConnection.onicecandidate = e => e.candidate && this.signal({candidate: e.candidate});
		}

		signal (data) {
			return this.peer.post(this.other, {type: "signal", from: this.peer.id, connection: this.id, serialization: this.serialization, ...data});
		}

		use (channel) {
			this.channel = channel;
			channel.onopen = () => this.emit("open");
			channel.onclose = () => this.emit("close");
			channel.onmessage = e => {
				note(this.label, "got", String(e.data).slice(0, 70));
				this.emit("data", e.data);
			};
		}

		async take ({description, candidate}) {
			// Each message is a request of its own, so a candidate can overtake the description that it belongs to.
			if (candidate && !this.peerConnection.remoteDescription) return void this.early.push(candidate);
			if (candidate) return this.peerConnection.addIceCandidate(candidate);
			await this.peerConnection.setRemoteDescription(description);
			for (const one of this.early.splice(0)) await this.peerConnection.addIceCandidate(one);
			if (description.type !== "offer") return;
			this.peerConnection.ondatachannel = e => this.use(e.channel);
			await this.peerConnection.setLocalDescription();
			await this.signal({description: this.peerConnection.localDescription});
		}

		send (text) {
			note(this.label, "sends", text.slice(0, 70), `with ${this.channel.bufferedAmount} waiting`);
			this.channel.send(text);
		}

		close () {
			this.channel?.close();
			this.peerConnection.close();
			this.emit("close");
		}
	}

	globalThis.Peer = class extends Emitter {
		constructor (id = crypto.randomUUID()) {
			super();
			this.label = `peer ${id.slice(0, 12)}:`;
			Object.assign(this, {id, destroyed: false, disconnected: false, connections: new Map()});
			this.source = new EventSource(`/broker?id=${encodeURIComponent(id)}`);
			this.source.onmessage = ({data}) => {
				const message = JSON.parse(data);
				if (message.type === "open") this.emit("open", id);
				else if (message.type === "taken") this.fail("unavailable-id");
				else this.take(message);
			};
		}

		async post (to, message) {
			// Without a network the message is lost, as with the real broker. WebKit still hears the broker then.
			const res = await fetch(`/broker?id=${encodeURIComponent(to)}`, {method: "POST", body: JSON.stringify(message)}).catch(() => null);
			if (!res?.ok) note(this.label, "lost a message", res?.status);
			if (res && !res.ok && message.description?.type === "offer") this.fail("peer-unavailable");
		}

		fail (type) {
			this.emit("error", Object.assign(new Error(type), {type}));
		}

		take (message) {
			let conn = this.connections.get(message.connection);
			if (!conn) {
				conn = new Connection(this, message.from, message.connection, message.serialization);
				this.connections.set(conn.id, conn);
				this.emit("connection", conn);
			}
			// Each connection has its own queue. Firefox never answers for a closed connection, and the others must go on.
			conn.queue = conn.queue.then(() => conn.take(message)).catch(console.error);
		}

		connect (other, {serialization}) {
			const conn = new Connection(this, other, crypto.randomUUID(), serialization);
			this.connections.set(conn.id, conn);
			conn.use(conn.peerConnection.createDataChannel("test"));
			// PeerJS tells a refused connection as an error of the type "webrtc" too.
			conn.peerConnection.setLocalDescription().then(() => conn.signal({description: conn.peerConnection.localDescription}), () => this.fail("webrtc"));
			return conn;
		}

		disconnect () {
			this.disconnected = true;
			this.source.close();
			this.emit("disconnected");
		}

		destroy () {
			this.destroyed = true;
			this.source.close();
			for (const conn of this.connections.values()) conn.close();
		}
	};
})();
