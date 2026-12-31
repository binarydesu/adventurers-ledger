// The questions of this browser over one connection to the table of a DM, and the check of what comes back.
import {ApiError} from "../../lib/api-error.js";

const ANSWER_MS = 25_000;

export const tableClosed = () => new ApiError(503, "table_closed", "The table of the DM is not open now");
export const tableFailed = reason => new ApiError(502, "table_failed", reason);

/** The pages read an answer without a check, so a wrong one ends here. */
export function checked (read) {
	try {
		return read();
	} catch (e) {
		throw tableFailed(`The table sent an answer that this app does not understand: ${e.message}`);
	}
}

/** One connection. `channel` is null as long as the connection starts. */
export class TableLine {
	#asked = new Map(); // number of the question -> {resolve, reject}
	#count = 0;

	constructor (channel = null) {
		this.channel = channel;
	}

	/** One request to the table. The table decides what this player may do. */
	ask (method, path, body, ms = ANSWER_MS) {
		// The connection can end between the start of a sync and its question. Nobody would answer then.
		if (this.channel.closed) return Promise.reject(tableClosed());
		return new Promise((resolve, reject) => {
			const n = ++this.#count;
			const end = fn => value => {
				clearTimeout(timer);
				this.#asked.delete(n);
				fn(value);
			};
			const timer = setTimeout(end(() => reject(tableClosed())), ms);
			this.#asked.set(n, {resolve: end(resolve), reject: end(reject)});
			// Until somebody listens to the channel, the first question of a new player waits for its answer here.
			this.channel.onMessage ||= message => message.t === "answer" && this.answered(message);
			this.channel.onClose ||= () => this.#asked.get(n)?.reject(tableClosed());
			this.channel.send({t: "request", n, method, path, body});
		});
	}

	answered ({n, status, error, message, body}) {
		const waiting = this.#asked.get(n);
		if (!waiting) return;
		if (status) waiting.reject(new ApiError(Number(status) || 500, String(error), String(message).slice(0, 300)));
		else waiting.resolve(body);
	}

	/** The connection ended: nobody answers the open questions any more. */
	ended () {
		for (const {reject} of this.#asked.values()) reject(tableClosed());
	}
}
