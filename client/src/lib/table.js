// The table of a party in the static edition, for the pages.
import {useCallback, useEffect, useState} from "react";
import {get} from "./api.js";
import {STATIC} from "./edition.js";
import {usePartyEvents} from "./live.js";

/** What the backend knows of the table, and a function that sets it. The table is null without a party, and with a server. */
export function useTable (partyId) {
	const id = STATIC ? partyId || null : null;
	const [table, setTable] = useState(null);
	const load = useCallback(() => (id ? get(`/api/local/table/${id}`).then(setTable, () => {}) : setTable(null)), [id]); // the party can be gone
	useEffect(() => {
		load();
	}, [load]);
	usePartyEvents(id, {table: load, hosting: load, party: load}); // the link has the settings of the party
	return [table, setTable];
}

/** Whether a player waits for a table that is not open. */
export const isAway = table => table?.role === "member" && table.state !== "online";

/** A value that lives as long as the tab. */
const ofTab = (key, none) => ({
	get () {
		try {
			return JSON.parse(sessionStorage.getItem(key)) || none;
		} catch {
			return none;
		}
	},
	set (value) {
		try {
			if (value?.length) sessionStorage.setItem(key, JSON.stringify(value));
			else sessionStorage.removeItem(key);
		} catch { /* storage not available */ }
	},
});

/** An invite link that waits until the player has a character. */
export const waitingInvite = ofTab("ledger.invite", "");
/** The homebrew of an invite that no repository has, so that the page does not offer it again after its new start. */
export const notFoundBrews = ofTab("ledger.notFoundBrews", []);
