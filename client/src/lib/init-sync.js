// Keeps the initiative list of the game master on the screen and on the server in step. The table does not wait for the
// network: each change shows at once, and without a connection it waits here until the server answers again.
// This file has no React code, so tests can run it.
import {mergeInitiative, undoStep} from "../../../shared/initiative.js";

const DELAY = 300;
const RETRY = 4000;
export const MAX_STEPS = 30;

/** `merged`, or `theirs` when both say the same. Then there is nothing left to send. */
const settle = (merged, theirs) => (JSON.stringify(merged) === JSON.stringify(theirs) ? theirs : merged);

export class InitSync {
	/**
	 * `send({initiative, version})` gives {initiative, stale?}. `stale` means that the server did not take the list,
	 * because another writer was faster. `onShow(initiative)` draws the list. `onState("saved" | "saving" | "offline")`.
	 * `steps` keeps the own steps for the undo: [{name, before, after}] or [{name, back}]. It belongs to the caller, so it can live longer.
	 */
	constructor ({send, onShow, steps = [], onState = () => {}, onError = () => {}, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = id => clearTimeout(id)}) {
		Object.assign(this, {send, onShow, steps, onState, onError, setTimer, clearTimer});
		this.base = null; // the list of the server that the own changes start from
		this.mine = null; // the list on the screen
		this.timer = null;
		this.active = false;
		this.closed = false;
	}

	get dirty () {
		return this.mine !== this.base;
	}

	/** A list from the server: the first load, a live event, or a reload after a lost connection. */
	receive (theirs) {
		if (this.base && (theirs.version || 0) < (this.base.version || 0)) return;
		this.#adopt(theirs);
	}

	#adopt (theirs) {
		const clean = !this.base || !this.dirty;
		this.mine = clean ? theirs : settle(mergeInitiative(this.base, this.mine, theirs), theirs);
		this.base = theirs;
		if (!this.closed) this.onShow(this.mine);
	}

	/** An own change. `fn(list)` returns the new list. A change with a `name` is a step that the user can take back. */
	change (fn, name = null) {
		const before = this.mine;
		this.mine = fn(before);
		if (name && JSON.stringify(before) !== JSON.stringify(this.mine)) {
			this.steps.push({name, before, after: this.mine});
			if (this.steps.length > MAX_STEPS) this.steps.shift();
		}
		this.onShow(this.mine);
		this.#plan(DELAY);
	}

	/** A step that happened outside of the list, for example at the card of a sidekick. `back()` takes it back and says if it worked. */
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
		else if (!await step.back()) this.steps.push(step);
	}

	#plan (ms) {
		this.clearTimer(this.timer);
		this.timer = this.setTimer(() => this.flush(), ms);
	}

	async flush () {
		this.clearTimer(this.timer);
		if (this.active || !this.base || !this.dirty) return;
		this.active = true;
		this.onState("saving");
		const sent = this.mine;
		let again = null;
		try {
			const res = await this.send({initiative: sent, version: this.base.version || 0});
			if (res.stale) {
				this.#adopt(res.initiative);
				again = 0;
			} else {
				// The answer is `sent` in the form of the server. What changed since then is on top of it.
				const later = this.mine === sent ? null : this.mine;
				const newer = (this.base.version || 0) > (res.initiative.version || 0);
				if (!newer) {
					this.mine = later ? settle(mergeInitiative(sent, later, res.initiative), res.initiative) : res.initiative;
					this.base = res.initiative;
					if (!this.closed) this.onShow(this.mine);
				}
				if (this.dirty) again = DELAY;
				else this.onState("saved");
			}
		} catch (e) {
			if (!e.status || e.status >= 500 || e.status === 429) {
				this.onState("offline");
				again = this.closed ? null : RETRY;
			} else {
				// The server refuses this list. Show what the server has.
				this.mine = this.base;
				if (!this.closed) this.onShow(this.mine);
				this.onState("saved");
				this.onError(e);
			}
		} finally {
			this.active = false;
		}
		if (again != null) this.#plan(again);
	}

	/** The page closes: send what is left. */
	close () {
		this.closed = true;
		return this.flush();
	}
}
