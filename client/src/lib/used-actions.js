// What the player used in this turn of the character, for the box "Actions". It stays for this browser tab, also after
// a reload. When the fight of the party reaches the turn of the character, it is empty again.
import {useCallback, useEffect, useRef, useState} from "react";
import {NOTHING_USED, followFight, readUsed, toggleUsed} from "@shared/used-actions.js";

const keyOf = id => `used-actions:${id}`;

function stored (id) {
	try {
		return readUsed(JSON.parse(sessionStorage.getItem(keyOf(id))));
	} catch {
		return NOTHING_USED;
	}
}

/** `init` comes from `usePartyFight`. It is null without a party, and for somebody who only reads the sheet. */
export function useUsedActions (id, init) {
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

	useEffect(() => {
		if (init) set(followFight(latest.current, init, id));
	}, [init, id, set]);

	return {
		used: state.used,
		toggle: type => set(toggleUsed(latest.current, type)),
		clear: () => set({...latest.current, used: []}),
	};
}
