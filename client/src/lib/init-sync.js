// Keeps the initiative list of the DM on the screen and on the server in step. The table does not wait for the
// network: each change shows at once, and without a connection it waits here until the server answers again.
// This file has no React code, so tests can run it.
import {mergeInitiative, undoStep} from "../../../shared/initiative.js";
import {clashOf} from "../../../shared/initiative-clash.js";

const DELAY = 300;
const RETRY = 4000;
const MAX_TRIED = 20;
export const MAX_STEPS = 30;

/** `merged`, or `theirs` when both say the same. Then there is nothing left to send. */
const settle = (merged, theirs) => (JSON.stringify(merged) === JSON.stringify(theirs) ? theirs : merged);

export class InitSync {
	/**
	 * `send({initiative, version})` gives {initiative, stale?}. `stale` means that the server did not take the list,
	 * because another writer was faster. `onShow(initiative)` draws the list. `onState("saved" | "saving" | "offline")`.
	 * `steps` keeps the own steps for the undo: [{name, before, after, open}] or [{name, back}]. The caller owns the list, so
	 * the list can live longer. A step is `open` until the server has it.
	 * `keep(draft, closed)` stores {base, mine} while a change is not on the server, and gets null when all of it is there.
	 * `onClash(clash)`: without a connection, the own changes and those of the server hit the same values (initiative-clash.js).
	 * Nothing goes to the server until `choose`. Null means that the question is over.
	 */
	constructor ({send, onShow, steps = [], keep = () => {}, onClash = () => {}, onState = () => {}, onError = () => {},
		setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = id => clearTimeout(id)}) {
		Object.assign(this, {send, onShow, steps, keep, onClash, onState, onError, setTimer, clearTimer});
		this.base = null; // the list of the server that the own changes start from
		this.mine = null; // the list on the screen
		this.timer = null;
		this.active = false;
		this.running = null; // the save on its way
		this.closed = false;
		this.late = false; // the open changes waited for the connection, or come from an earlier visit of the page
		this.tried = []; // the lists that went out without an answer
		this.theirs = null; // the list of the server while the DM has to choose
		this.waiting = null; // the newest list of the server that arrived during a save
	}

	get dirty () {
		return this.mine !== this.base;
	}

	/** A list from the server: the first load, a live event, or a reload after a lost connection. */
	receive (theirs) {
		const known = this.waiting || this.theirs || this.base;
		if (known && (theirs.version || 0) < (known.version || 0)) return;
		// It can be the live event of the save on its way. As the list of somebody else, it would bring back what the DM
		// has removed since then. After the answer, the own changes start from the saved list.
		if (this.active) {
			this.waiting = theirs;
			return;
		}
		const asked = this.theirs;
		this.#adopt(theirs);
		if (asked && !this.theirs && this.dirty) this.#plan(DELAY);
	}

	/** The open changes of an earlier visit of the page: {base, mine}. They go to the server like changes of now. */
	resume ({base, mine}) {
		Object.assign(this, {base, mine, late: true});
		this.#show();
		this.#plan(DELAY);
	}

	#show () {
		this.keep(this.dirty ? {base: this.base, mine: this.mine} : null, this.closed);
		if (!this.closed) this.onShow(this.mine);
	}

	/** The own changes go on top of a list of the server. After a time without a connection, the same values are a question for the DM. */
	#adopt (theirs) {
		const clean = !this.base || !this.dirty;
		const clash = !clean && this.late ? clashOf(this.base, this.mine, theirs, this.tried) : null;
		if (clash || this.theirs) this.onClash(clash);
		this.theirs = clash ? theirs : null;
		if (clash) return this.onState("saving"); // the connection is back, and the DM has the next step
		this.mine = clean ? theirs : settle(mergeInitiative(this.base, this.mine, theirs), theirs);
		this.base = theirs;
		this.#show();
	}

	/** The answer of the DM after `onClash`: the own changes count, or those of the server. */
	choose (own) {
		const {theirs} = this;
		if (!theirs) return;
		this.theirs = null;
		this.late = false;
		this.tried = [];
		this.onClash(null);
		if (!own) this.#discard();
		this.#adopt(theirs);
		if (this.dirty) this.#plan(0);
		else this.onState("saved");
	}

	/** The own changes that are not on the server do not count. Their steps go too: an undo of them has nothing to take back. */
	#discard () {
		this.mine = this.base;
		const kept = this.steps.filter(step => !step.open);
		this.steps.splice(0, this.steps.length, ...kept);
	}

	/** An own change. `fn(list)` returns the new list. A change with a `name` is a step that the user can take back. */
	change (fn, name = null) {
		const before = this.mine;
		this.mine = fn(before);
		if (name && JSON.stringify(before) !== JSON.stringify(this.mine)) {
			this.steps.push({name, before, after: this.mine, open: true});
			if (this.steps.length > MAX_STEPS) this.steps.shift();
		}
		this.#show();
		this.#plan(DELAY);
	}

	/**
	 * A step that happened outside of the list, for example at the card of a sidekick. `back()` takes it back. It gives false
	 * when that can work later, and null when the server refuses it, for example because the sidekick is gone.
	 */
	addStep (name, back) {
		this.steps.push({name, back});
		if (this.steps.length > MAX_STEPS) this.steps.shift();
	}

	/** The name of the step that `undo` takes back, or null. */
	get lastStep () {
		return this.steps.at(-1)?.name ?? null;
	}

	async undo () {
		const step = this.steps.pop();
		if (!step) return;
		if (!step.back) this.change(now => undoStep(step, now));
		else if (await step.back() === false) this.steps.push(step);
	}

	#plan (ms) {
		this.clearTimer(this.timer);
		this.timer = this.setTimer(() => this.flush(), ms);
	}

	/** Send what is open, if no save is on its way. */
	flush () {
		this.clearTimer(this.timer);
		if (!this.active && this.base && this.dirty && !this.theirs) this.running = this.#save();
		return this.running;
	}

	async #save () {
		this.active = true;
		this.onState("saving");
		const sent = this.mine;
		const steps = this.steps.filter(step => step.open);
		if (this.tried.at(-1) !== sent) this.tried = [...this.tried, sent].slice(-MAX_TRIED);
		let again = null;
		try {
			const res = await this.send({initiative: sent, version: this.base.version || 0});
			if (res.stale) {
				this.#adopt(res.initiative);
				again = this.theirs ? null : 0;
			} else {
				// The answer is `sent` in the form of the server. What changed since then is on top of it.
				const later = this.mine === sent ? null : this.mine;
				this.mine = later ? settle(mergeInitiative(sent, later, res.initiative), res.initiative) : res.initiative;
				this.base = res.initiative;
				for (const step of steps) step.open = false;
				this.late = false;
				this.tried = [];
				this.#show();
				if (this.dirty) again = DELAY;
				else this.onState("saved");
			}
		} catch (e) {
			if (!e.status || e.status >= 500 || e.status === 429) {
				this.late = true;
				this.onState("offline");
				again = this.closed ? null : RETRY;
			} else {
				// The server refuses this list. Show what the server has.
				this.#discard();
				this.late = false;
				this.tried = [];
				this.#show();
				this.onState("saved");
				this.onError(e);
			}
		} finally {
			this.active = false;
		}
		if (again != null) this.#plan(again);
		this.#receiveWaiting();
	}

	/** The save is over: now the list counts that arrived during it, if it is newer than the answer. */
	#receiveWaiting () {
		const {waiting} = this;
		this.waiting = null;
		if (waiting) this.receive(waiting);
	}

	/** Send what is open now. Returns whether the server has all of it within `ms`. */
	async finish (ms) {
		const all = async () => {
			for (let i = 0; i < 3 && this.dirty && !this.late && !this.theirs; i++) await this.flush();
		};
		await Promise.race([all(), new Promise(done => setTimeout(done, ms))]);
		return !this.dirty;
	}

	/** The page closes: send what is left. */
	close () {
		this.closed = true;
		return this.flush();
	}
}
