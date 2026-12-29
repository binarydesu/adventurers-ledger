// What the DM sent to the group last, for the sheet of one member.
import {useState} from "react";

const SIGNAL_HOURS = 12;

/**
 * What the DM sent to the group last: a rest or a level-up. It shows on the sheet of a member until the player
 * dismisses it, at most for some hours. This browser remembers what was dismissed for each character.
 */
export function usePartySignal (characterId, party) {
	const storeKey = `ledger:signal:${characterId}`;
	const [live, setLive] = useState(null);
	const [seen, setSeen] = useState(() => {
		try {
			return localStorage.getItem(storeKey);
		} catch {
			return null;
		}
	});
	const signal = live || party?.signal || null;
	const fresh = signal && Date.now() - Date.parse(signal.at) < SIGNAL_HOURS * 3600e3;
	const member = party?.myCharacters?.includes(characterId);
	return {
		signal: party && member && fresh && signal.id !== seen ? signal : null,
		receive: setLive,
		dismiss: () => {
			setSeen(signal.id);
			try {
				localStorage.setItem(storeKey, signal.id);
			} catch { /* storage not available */ }
		},
	};
}
