// Server-Sent Events subscription for a party (auto-reconnect is built into EventSource).
import {useEffect, useRef, useState} from "react";

export function usePartyEvents (partyId, handlers) {
	const ref = useRef(handlers);
	ref.current = handlers;
	const [connected, setConnected] = useState(false);
	useEffect(() => {
		if (!partyId) return undefined;
		const es = new EventSource(`/api/parties/${encodeURIComponent(partyId)}/events`, {withCredentials: true});
		es.onopen = () => setConnected(true);
		es.onerror = () => setConnected(false);
		const on = name => e => {
			try {
				ref.current[name]?.(JSON.parse(e.data));
			} catch { /* ignore malformed */ }
		};
		for (const name of ["character", "roll", "initiative", "party", "notes", "treasury", "signal"]) es.addEventListener(name, on(name));
		return () => es.close();
	}, [partyId]);
	return connected;
}
