// The requests to the 5etools source, for the data and for the pictures: never more than a few at the same time.

/** `docs/server/README.md` names this number. */
const MAX_REQUESTS = 4;

export class RequestQueue {
	#free = MAX_REQUESTS;
	#waiting = [];

	/** Waits for a free place. Each `take` needs one `give`. */
	take () {
		if (this.#free) {
			this.#free--;
			return Promise.resolve();
		}
		return new Promise(go => this.#waiting.push(go));
	}

	give () {
		const next = this.#waiting.shift();
		if (next) next();
		else this.#free++;
	}

	async run (work) {
		await this.take();
		try {
			return await work();
		} finally {
			this.give();
		}
	}
}

/** The queue of the server as the build process sees it: it asks over the IPC channel for a place. See `lendPlaces`. */
export class RemoteQueue extends RequestQueue {
	#waiting = [];

	constructor (channel) {
		super();
		this.channel = channel;
		channel.on("message", msg => {
			if (msg?.type === "go") this.#waiting.shift()?.();
		});
	}

	take () {
		return new Promise(go => {
			this.#waiting.push(go);
			this.channel.send({type: "take"});
		});
	}

	give () {
		this.channel.send({type: "give"});
	}
}

/** Lends places of the queue to a build process. The process gets them one by one. Its end gives all of them back. */
export function lendPlaces (queue, child) {
	let lent = 0;
	let ended = false;
	child.on("message", async msg => {
		if (msg?.type === "give" && lent) {
			lent--;
			queue.give();
		}
		if (msg?.type !== "take") return;
		await queue.take();
		if (ended || !child.connected) return queue.give();
		lent++;
		child.send({type: "go"});
	});
	child.on("exit", () => {
		ended = true;
		for (; lent; lent--) queue.give();
	});
}
