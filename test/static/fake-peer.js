// Stands in for lib/peerjs.js of a 5etools site in the browser tests. It has the part of PeerJS that the Ledger uses,
// with real WebRTC connections. Its broker is the test server, so the tests need no internet.
(() => {
	class Emitter {
		constructor () {
			this.handlers = {};
		}

		on (name, fn) {
			(this.handlers[name] ||= []).push(fn);
		}

		emit (name, value) {
			for (const fn of this.handlers[name] || []) fn(value);
		}
	}

	const log = (...parts) => console.log("[DEBUG-wk]", Date.now() % 100000, ...parts);

	class Connection extends Emitter {
		constructor (peer, other, id, serialization) {
			super();
			Object.assign(this, {peer, other, id, serialization, early: [], peerConnection: new RTCPeerConnection()});
			this.peerConnection.onicecandidate = e => e.candidate && this.signal({candidate: e.candidate});
		}

		signal (data) {
			log("send", this.id.slice(0, 4), data.description?.type || data.candidate?.candidate);
			return this.peer.post(this.other, {type: "signal", from: this.peer.id, connection: this.id, serialization: this.serialization, ...data});
		}

		use (channel) {
			this.channel = channel;
			const pc = this.peerConnection;
			pc.onconnectionstatechange = () => log("state", this.id.slice(0, 4), pc.connectionState, pc.iceConnectionState);
			channel.onopen = () => {
				log("open", this.id.slice(0, 4));
				this.emit("open");
			};
			channel.onclose = () => this.emit("close");
			channel.onmessage = e => this.emit("data", e.data);
		}

		async take ({description, candidate}) {
			log("got", this.id.slice(0, 4), description?.type || candidate?.candidate, "remote:", Boolean(this.peerConnection.remoteDescription));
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
			Object.assign(this, {id, destroyed: false, disconnected: false, connections: new Map(), queue: Promise.resolve()});
			this.source = new EventSource(`/broker?id=${encodeURIComponent(id)}`);
			this.source.onmessage = ({data}) => {
				const message = JSON.parse(data);
				if (message.type === "open") this.emit("open", id);
				else if (message.type === "taken") this.fail("unavailable-id");
				else this.queue = this.queue.then(() => this.take(message)).catch(console.error);
			};
		}

		async post (to, message) {
			const res = await fetch(`/broker?id=${encodeURIComponent(to)}`, {method: "POST", body: JSON.stringify(message)});
			if (!res.ok && message.description?.type === "offer") this.fail("peer-unavailable");
		}

		fail (type) {
			this.emit("error", Object.assign(new Error(type), {type}));
		}

		async take (message) {
			let conn = this.connections.get(message.connection);
			if (!conn) {
				conn = new Connection(this, message.from, message.connection, message.serialization);
				this.connections.set(conn.id, conn);
				this.emit("connection", conn);
			}
			await conn.take(message);
		}

		connect (other, {serialization}) {
			const conn = new Connection(this, other, crypto.randomUUID(), serialization);
			this.connections.set(conn.id, conn);
			conn.use(conn.peerConnection.createDataChannel("test"));
			conn.peerConnection.setLocalDescription().then(() => conn.signal({description: conn.peerConnection.localDescription}));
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
