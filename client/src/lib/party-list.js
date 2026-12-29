// A list of a party that its page shows and that changes live: the clocks and the sidekicks.
import {useCallback, useEffect, useRef, useState} from "react";
import {get} from "./api.js";
import {usePartyEvents} from "./live.js";

/**
 * `name` is the last part of the route, the key in its answer and the name of the event. `added(list, event)` puts the
 * entry of an event into the list. Returns the list, which is null until the first answer, the address, and
 * `change(fn)` for the answer of a request.
 */
export function usePartyList (partyId, name, added) {
	const base = `/api/parties/${partyId}/${name}`;
	const [list, setList] = useState(null);
	const changes = useRef(0);
	const change = useCallback(fn => {
		changes.current++;
		setList(old => fn(old || []));
	}, []);
	const load = useCallback(() => {
		const before = changes.current;
		// When an entry changed in the meantime, the answer can be older than the page.
		get(base).then(r => (changes.current === before ? setList(r[name]) : load()), () => {
			// The table of a DM with an older app has no such list. Then the page looks as before.
			setList(old => old || []);
		});
	}, [base, name]);
	const connected = usePartyEvents(partyId, {
		[name]: e => change(old => (e.op === "upsert" ? added(old, e) : old.filter(x => x.id !== e.id))),
		party: e => {
			if (!e.deleted) load();
		},
	});
	// Live events of the time without a connection are gone, so this asks again with each new connection.
	useEffect(load, [load, connected]);
	return {list, base, change};
}
