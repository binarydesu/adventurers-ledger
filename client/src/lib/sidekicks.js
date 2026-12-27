// The sidekicks of a party for its pages. The DM gets all of them, and a player only the ones that the DM shares.
import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {get, post, put} from "./api.js";
import {useApp} from "./app.jsx";
import {usePartyEvents} from "./live.js";

/** An answer and a live update can arrive in any order, so only a newer card replaces the shown one. */
const newer = (list, card) => list.map(x => (x.id === card.id && card.version >= x.version ? card : x));
const withCard = (list, card) => (list.some(x => x.id === card.id) ? newer(list, card) : [...list, card].sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1)));

/** `list` is null until the first answer. The changes return true, false without an answer, or null when the server refuses. */
export function useSidekicks (partyId) {
	const {toast} = useApp();
	const base = `/api/parties/${partyId}/sidekicks`;
	const [list, setList] = useState(null);
	const changes = useRef(0);
	const change = useCallback(fn => {
		changes.current++;
		setList(old => fn(old || []));
	}, []);
	const load = useCallback(() => {
		const before = changes.current;
		// When a sidekick changed in the meantime, the answer can be older than the page.
		get(base).then(r => (changes.current === before ? setList(r.sidekicks) : load()), () => {
			// The table of a DM with an older app has no sidekicks. Then the page looks as before.
			setList(old => old || []);
		});
	}, [base]);
	const connected = usePartyEvents(partyId, {
		sidekicks: e => change(old => (e.op === "upsert" ? withCard(old, e.sidekick) : old.filter(x => x.id !== e.id))),
		party: e => {
			if (!e.deleted) load();
		},
	});
	// Live events of the time without a connection are gone, so this asks again with each new connection.
	useEffect(load, [load, connected]);

	return useMemo(() => {
		const send = async request => {
			try {
				const {sidekick} = await request;
				// The DM can end the sharing before this answer arrives. Then the card stays away.
				change(old => newer(old, sidekick));
				return true;
			} catch (e) {
				toast(e.message, "error");
				return !e.status || e.status >= 500 || e.status === 429 ? false : null;
			}
		};
		return {
			list,
			changeHp: (id, {kind, n}) => send(post(`${base}/${id}/hp`, {kind, n})),
			share: (id, sharedWith) => send(put(`${base}/${id}`, {sharedWith})),
		};
	}, [list, base, change, toast]);
}
