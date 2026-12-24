// Two or more static editions in one process, for tests: each has its own database in memory, and a stand-in for the
// broker and the direct connections joins them.
import {LedgerApp} from "../client/src/backend/static/app.js";
import {MemoryDb} from "../client/src/backend/static/db.js";

/** The broker: `between(line pair)` can stand in the middle of a connection. */
export class FakeNet {
	constructor () {
		this.places = new Map();
		this.count = 0;
		this.sent = [];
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
		const {send} = a;
		a.send = text => {
			this.sent.push(text);
			send.call(a, text);
		};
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

export function makeApp (net, {db = new MemoryDb(), compendium = async () => null, channel = null} = {}) {
	const app = new LedgerApp({db, transport: net.transport(), compendium, siteUrl: "https://site.example/", channel});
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
