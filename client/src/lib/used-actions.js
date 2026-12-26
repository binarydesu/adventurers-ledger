// What the player used in this turn of the character, for the box "Actions". It stays for this browser tab, also after
// a reload. When the fight of the party reaches the turn of the character, it is empty again.
import {useCallback, useEffect, useRef, useState} from "react";
import {get} from "./api.js";
import {usePartyEvents} from "./live.js";
import {NOTHING_USED, followFight, readUsed, toggleUsed} from "@shared/used-actions.js";

const keyOf = id => `used-actions:${id}`;

function stored (id) {
	try {
		return readUsed(JSON.parse(sessionStorage.getItem(keyOf(id))));
	} catch {
		return NOTHING_USED;
	}
}

/** `partyId` is null without a party, and for somebody who only reads the sheet. */
export function useUsedActions (id, partyId) {
	const [state, setState] = useState(() => stored(id));
	const latest = useRef(state);
	const set = useCallback(next => {
		if (next === latest.current) return;
		latest.current = next;
		setState(next);
		try {
			if (next === NOTHING_USED) sessionStorage.removeItem(keyOf(id));
			else sessionStorage.setItem(keyOf(id), JSON.stringify(next));
		} catch { /* storage not available */ }
	}, [id]);
	useEffect(() => {
		latest.current = stored(id);
		setState(latest.current);
	}, [id]);

	const seen = useRef(0); // the number of live events, so that a late answer does not replace a newer one
	const connected = usePartyEvents(partyId, {
		initiative: init => {
			seen.current++;
			set(followFight(latest.current, init, id));
		},
	});
	// The sheet can open in the middle of a fight, and live events of the time without a connection are gone.
	useEffect(() => {
		if (!partyId || !connected) return undefined;
		let gone = false;
		const before = seen.current;
		get(`/api/parties/${partyId}/initiative`).then(({initiative}) => {
			if (!gone && seen.current === before) set(followFight(latest.current, initiative, id));
		}).catch(() => { /* without an answer, the button still works */ });
		return () => {
			gone = true;
		};
	}, [partyId, connected, id, set]);

	return {
		used: state.used,
		toggle: type => set(toggleUsed(latest.current, type)),
		clear: () => set({...latest.current, used: []}),
	};
}
