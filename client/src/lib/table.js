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
	usePartyEvents(id, {table: load, hosting: load});
	return [table, setTable];
}

/** Whether a player waits for a table that is not open. */
export const isAway = table => table?.role === "member" && table.state !== "online";

const KEY = "ledger.invite";
/** An invite link that waits until the player has a character. It lives as long as the tab. */
export const waitingInvite = {
	get () {
		try {
			return sessionStorage.getItem(KEY) || "";
		} catch {
			return "";
		}
	},
	set (invite) {
		try {
			if (invite) sessionStorage.setItem(KEY, invite);
			else sessionStorage.removeItem(KEY);
		} catch { /* storage not available */ }
	},
};
