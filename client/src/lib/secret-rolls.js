// The switch "Secret" of the DM. It counts for all rolls in a party and stays in this browser.
import {useCallback, useState} from "react";
import {storage} from "./api.js";

/** The parties whose DM rolls in secret in this browser. */
const SECRET_KEY = "ledger.secretRolls";
const secretParties = () => {
	const saved = storage.get(SECRET_KEY, []);
	return Array.isArray(saved) ? saved : [];
};

/** Gives {isSecret(partyId), setSecret(partyId, on), readAgain()}. `readAgain` is for a file with settings. */
export function useSecretRolls () {
	const [parties, setParties] = useState(secretParties);
	const setSecret = useCallback((partyId, on) => {
		const next = [...secretParties().filter(id => id !== partyId), ...(on ? [partyId] : [])];
		storage.set(SECRET_KEY, next);
		setParties(next);
	}, []);
	const readAgain = useCallback(() => setParties(secretParties()), []);
	const isSecret = useCallback(partyId => parties.includes(partyId), [parties]);
	return {isSecret, setSecret, readAgain};
}
