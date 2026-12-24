// The live events of a party for a component.
import {useEffect, useRef, useState} from "react";
import {openEvents} from "@backend";

/** `handlers` has a function for each event name. Returns whether the connection stands. */
export function usePartyEvents (partyId, handlers) {
	const ref = useRef(handlers);
	ref.current = handlers;
	const [connected, setConnected] = useState(false);
	useEffect(() => {
		if (!partyId) return undefined;
		return openEvents(partyId, (name, data) => {
			try {
				ref.current[name]?.(data);
			} catch { /* a broken event must not stop the next ones */ }
		}, setConnected);
	}, [partyId]);
	return connected;
}
