// The live events of the static edition, in place of server/live.js. The events of a request go out after its changes
// are saved: to the pages of this tab, to the other tabs of this browser, and to the players at an open table.
import {LOCAL_USER} from "./db.js";

export class TabLive {
	#waiting = null;
	#listeners = new Set();

	/** `usersOf(partyId)` gives the ids of all users of a party. `copy(data)` gives a copy for the pages. `channel` is a BroadcastChannel or null. */
	constructor ({usersOf, copy = structuredClone, channel = null}) {
		this.usersOf = usersOf;
		this.copy = copy;
		this.channel = channel;
		if (channel) channel.onmessage = ({data}) => this.#deliver(data);
	}

	/** `fn({partyId, event, data, userId})` gets each event for each user. Returns a function that ends it. */
	listen (fn) {
		this.#listeners.add(fn);
		return () => this.#listeners.delete(fn);
	}

	/** Events for one page of this browser. */
	subscribe (partyId, fn) {
		return this.listen(e => {
			if (e.partyId === partyId && e.userId === LOCAL_USER) fn(e.event, e.data);
		});
	}

	publish (partyId, event, data) {
		this.publishEach(partyId, event, () => data);
	}

	/** As in server/live.js: `fn({userId})` gives the data for one user, or undefined for no event. */
	publishEach (partyId, event, fn) {
		const list = [];
		for (const userId of this.usersOf(partyId)) {
			const data = fn({userId, partyId});
			// The documents can change before the event goes out.
			if (data !== undefined) list.push({partyId, event, userId, data: this.copy(data)});
		}
		this.#add(list);
	}

	/** An event for the pages of this tab only. */
	page (partyId, event, data) {
		this.#deliver([{partyId, event, userId: LOCAL_USER, data}]);
	}

	/** An event for all tabs of this browser. The players do not get it. */
	tabs (partyId, event) {
		this.#send([{partyId, event, userId: LOCAL_USER, data: {}}]);
	}

	/** The user is no longer in the party. The table then ends the connection. */
	kick (partyId, userId) {
		this.#add([{partyId, event: "kick", userId, data: null}]);
	}

	#add (list) {
		if (this.#waiting) this.#waiting.push(...list);
		else this.#send(list);
	}

	#send (list) {
		if (!list.length) return;
		this.channel?.postMessage(list);
		this.#deliver(list);
	}

	#deliver (list) {
		for (const e of list) for (const fn of [...this.#listeners]) fn(e);
	}

	begin () {
		this.#waiting = [];
	}

	commit () {
		const list = this.#waiting;
		this.#waiting = null;
		this.#send(list);
	}

	drop () {
		this.#waiting = null;
	}
}
