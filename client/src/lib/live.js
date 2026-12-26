// The live events of a party for a component.
import {useEffect, useRef, useState} from "react";
import {openEvents} from "@backend";

/** The open connections. All components of a page share the one of their party: a browser allows only a few for each host. */
const streams = new Map();

function listen (partyId, listener) {
	let stream = streams.get(partyId);
	if (!stream) {
		stream = {listeners: new Set(), connected: false, close: null};
		streams.set(partyId, stream);
		const {listeners} = stream;
		stream.close = openEvents(partyId, (name, data) => {
			for (const l of [...listeners]) l.event(name, data);
		}, connected => {
			stream.connected = connected;
			for (const l of [...listeners]) l.state(connected);
		});
	}
	stream.listeners.add(listener);
	listener.state(stream.connected);
	return () => {
		stream.listeners.delete(listener);
		if (stream.listeners.size) return;
		streams.delete(partyId);
		stream.close();
	};
}

/** `handlers` has a function for each event name. Returns whether the connection stands. */
export function usePartyEvents (partyId, handlers) {
	const ref = useRef(handlers);
	ref.current = handlers;
	const [connected, setConnected] = useState(false);
	useEffect(() => {
		if (!partyId) return undefined;
		return listen(partyId, {
			event: (name, data) => {
				try {
					ref.current[name]?.(data);
				} catch { /* a broken event must not stop the next ones */ }
			},
			state: setConnected,
		});
	}, [partyId]);
	return connected;
}
