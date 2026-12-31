// The initiative of a party for the sheet: the list as the user may see it, up to date with the live events.
import {useEffect, useRef, useState} from "react";
import {get} from "./api.js";
import {usePartyEvents} from "./live.js";

const NOTHING = {partyId: null, init: null};

/**
 * {init, connected}. `init` is null until the first answer over a connection. Without a connection, it stays as it was last.
 * `partyId` is null without a party.
 */
export function usePartyFight (partyId) {
	const [known, setKnown] = useState(NOTHING);
	const seen = useRef(0); // the number of live events, so that a late answer does not replace a newer one
	const connected = usePartyEvents(partyId, {
		initiative: init => {
			seen.current++;
			setKnown({partyId, init});
		},
	});
	// The sheet can open in the middle of a fight, and live events of the time without a connection are gone.
	useEffect(() => {
		if (!partyId || !connected) return undefined;
		let gone = false;
		const before = seen.current;
		get(`/api/parties/${partyId}/initiative`).then(({initiative}) => {
			if (!gone && seen.current === before) setKnown({partyId, init: initiative});
		}).catch(() => { /* the next event or connection brings the list */ });
		return () => {
			gone = true;
		};
	}, [partyId, connected]);
	return {init: known.partyId === partyId ? known.init : null, connected};
}
