// The changes of one character that the server does not have yet. The queue keeps the newest value of each field
// and the first old value until the server confirms them. This file has no React code, so tests can run it.
import {applyFields} from "../../../shared/character-fields.js";

const RETRY = [2, 5, 10, 30, 60];

/** A random name for one writer. The server uses it to know the own earlier changes of a writer. */
export const makeSender = () => {
	const bytes = new Uint8Array(12);
	globalThis.crypto.getRandomValues(bytes);
	return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
};

/**
 * Errors that can pass without a change of the data: no connection, a server problem, too many requests. A server
 * that still runs an older version does not know the route and answers 405 until its restart.
 */
const isTemporary = e => !e.status || e.status >= 500 || e.status === 429 || e.status === 405;
/** The server does not let this user save. A second try gives the same answer. */
const isFinal = e => e.status === 403 || e.status === 404;

export class SaveQueue {
	/** `send(body)` gives the answer of the server: {version, notices, summary, data?}. */
	constructor (send, {now = Date.now, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = id => clearTimeout(id), sender = makeSender()} = {}) {
		Object.assign(this, {send, now, setTimer, clearTimer, sender});
		this.waiting = new Map(); // field -> {field, old, value, at}
		this.running = new Map(); // the changes of the request that runs now
		this.version = 0; // the version of the document that the screen shows
		this.seen = 0; // the newest version that a live event named
		this.summary = null;
		this.summaryDue = false;
		this.unsaved = false; // a save failed, and the changes wait for the next try
		this.active = null;
		this.failures = 0;
		this.loads = 0;
		this.answers = 0;
		this.listener = {};
	}

	/** Add what changed: [{field, old, value}]. */
	add (changes) {
		for (const c of changes) {
			const have = this.waiting.get(c.field);
			this.waiting.set(c.field, {field: c.field, old: have ? have.old : c.old, value: c.value, at: this.now()});
		}
	}

	/** The document of the server with the changes that it does not have yet. */
	overlay (data) {
		return applyFields(applyFields(data, [...this.running.values()]), [...this.waiting.values()]);
	}

	/** Save after a pause. A new call starts the pause again. */
	plan (ms) {
		this.clearTimer(this.timer);
		this.timer = this.setTimer(() => this.flush(), ms);
	}

	/** The document came from the server. False when an answer that arrived in between is newer. */
	loaded (version, answersBefore) {
		if (this.answers !== answersBefore && version < this.version) return false;
		this.version = version;
		this.seen = Math.max(version, this.active ? this.seen : 0);
		this.loads++;
		return true;
	}

	/** Save the waiting changes now. One request runs at a time, and the next one follows it. */
	flush () {
		this.clearTimer(this.timer);
		if (this.active) {
			this.again = true;
			return this.active;
		}
		if (!this.waiting.size && !this.summaryDue) return Promise.resolve();
		this.active = this.#run().finally(() => {
			this.active = null;
			this.listener.onState?.();
		});
		this.listener.onState?.();
		return this.active;
	}

	/** The character goes away: save nothing more. `remove` deletes it. When that fails, the changes still wait. */
	async discard (remove) {
		this.clearTimer(this.timer);
		await this.active;
		this.clearTimer(this.timer);
		await remove();
		this.waiting.clear();
		this.summaryDue = false;
		this.unsaved = false;
	}

	async #run () {
		do {
			this.again = false;
			const summaryDue = this.summaryDue;
			this.summaryDue = false;
			this.running = this.waiting;
			this.waiting = new Map();
			const now = this.now();
			const changes = [...this.running.values()].map(({field, old, value, at}) => ({field, old, value, age: Math.max(0, now - at)}));
			const loads = this.loads;
			try {
				const res = await this.send({sender: this.sender, version: this.version, changes, summary: this.summary});
				this.running = new Map();
				this.answers++;
				this.failures = 0;
				this.unsaved = false;
				// The document was loaded while the request ran, and it is newer than this answer.
				const older = this.loads !== loads && res.version < this.version;
				if (!older) this.version = res.version;
				this.listener.onAnswer?.(older ? {...res, data: undefined} : res);
			} catch (e) {
				if (summaryDue && isTemporary(e)) this.summaryDue = true;
				this.#failed(e);
				return;
			}
		} while ((this.again && this.waiting.size) || this.summaryDue);
	}

	#failed (e) {
		const kept = this.running;
		this.running = new Map();
		if (isFinal(e)) {
			this.waiting.clear();
			this.unsaved = false;
			this.listener.onError?.(e);
			return;
		}
		// A field can have changed again: its newest value counts, with the first old value.
		for (const c of this.waiting.values()) kept.set(c.field, {...c, old: kept.has(c.field) ? kept.get(c.field).old : c.old});
		this.waiting = kept;
		this.unsaved = true;
		if (isTemporary(e)) this.plan(RETRY[Math.min(this.failures++, RETRY.length - 1)] * 1000);
		// The server refused the values. They go out again with the next change, which can correct them.
		else this.listener.onError?.(e);
	}
}
