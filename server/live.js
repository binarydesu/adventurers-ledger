// Server-Sent Events hub: live updates per party (character status, dice rolls, initiative).
// Each stream belongs to a session. A stream ends as soon as its session ends: sign-out, password
// change, or an admin who disables the account. The hub checks this before every write and in a
// sweep that the API runs after it removes sessions.

const MAX_STREAMS_PER_USER = 8;

export class LiveHub {
	constructor ({isSessionValid = () => true} = {}) {
		this.isSessionValid = isSessionValid;
		this.channels = new Map(); // partyId -> Set<{res, userId, sessionKey, partyId}>
		setInterval(() => this.ping(), 25_000).unref();
	}

	countForUser (userId) {
		let n = 0;
		for (const set of this.channels.values()) for (const c of set) if (c.userId === userId) n++;
		return n;
	}

	subscribe (partyId, userId, req, res, sessionKey = null) {
		if (this.countForUser(userId) >= MAX_STREAMS_PER_USER) {
			res.writeHead(429, {"Content-Type": "text/plain"});
			res.end("Too many streams");
			return;
		}
		res.writeHead(200, {
			"Content-Type": "text/event-stream; charset=utf-8",
			"Cache-Control": "no-store",
			"Connection": "keep-alive",
			"X-Accel-Buffering": "no",
		});
		res.write("retry: 3000\n\n");
		const client = {res, userId, sessionKey, partyId};
		if (!this.channels.has(partyId)) this.channels.set(partyId, new Set());
		this.channels.get(partyId).add(client);
		const cleanup = () => this.remove(client);
		req.on("close", cleanup);
		res.on("error", cleanup);
	}

	remove (client) {
		const set = this.channels.get(client.partyId);
		set?.delete(client);
		if (set && !set.size) this.channels.delete(client.partyId);
	}

	drop (client) {
		this.remove(client);
		try {
			client.res.end();
		} catch { /* already closed */ }
	}

	/** True if the stream may still receive data; otherwise it is closed. */
	alive (client) {
		if (client.sessionKey && !this.isSessionValid(client.sessionKey)) {
			this.drop(client);
			return false;
		}
		return true;
	}

	write (client, payload) {
		if (!this.alive(client)) return;
		try {
			client.res.write(payload);
		} catch { /* closed */ }
	}

	publish (partyId, event, data) {
		const set = this.channels.get(partyId);
		if (!set) return;
		const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
		for (const c of [...set]) this.write(c, payload);
	}

	/** Data per recipient: fn(client) returns the data, or undefined to send nothing to that stream. */
	publishEach (partyId, event, fn) {
		const set = this.channels.get(partyId);
		if (!set) return;
		for (const c of [...set]) {
			if (!this.alive(c)) continue;
			const data = fn(c);
			if (data === undefined) continue;
			try {
				c.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
			} catch { /* closed */ }
		}
	}

	/** Disconnect a user from a party channel (e.g. after leaving or being removed). */
	kick (partyId, userId) {
		const set = this.channels.get(partyId);
		if (!set) return;
		for (const c of [...set]) if (c.userId === userId) this.drop(c);
	}

	/** End every stream. For the shutdown: a stream never ends by itself. */
	closeAll () {
		for (const set of [...this.channels.values()]) for (const c of [...set]) {
			this.drop(c);
			// The connection of a stream serves nothing else, so it ends with the stream.
			c.res.socket?.end();
		}
	}

	/** Close every stream whose session is gone. The API calls this after it removes sessions. */
	sweep () {
		for (const set of [...this.channels.values()]) for (const c of [...set]) this.alive(c);
	}

	ping () {
		for (const set of [...this.channels.values()]) for (const c of [...set]) this.write(c, ": ping\n\n");
	}
}
