// The clocks of a party for its pages. A player gets only the visible ones.
import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {del, get, post, put} from "./api.js";
import {useApp} from "./app.jsx";
import {usePartyEvents} from "./live.js";

/** An answer and a live update can arrive in any order, so only a newer clock replaces the shown one. */
function withClock (list, clock) {
	const old = list.find(c => c.id === clock.id);
	if (!old) return [...list, clock].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
	return clock.version < old.version ? list : list.map(c => (c === old ? clock : c));
}

/** `list` is null until the first answer. The changes are for the DM. They return whether it worked. */
export function useClocks (partyId) {
	const {toast} = useApp();
	const base = `/api/parties/${partyId}/clocks`;
	const [list, setList] = useState(null);
	const changes = useRef(0);
	const change = useCallback(fn => {
		changes.current++;
		setList(old => fn(old || []));
	}, []);
	const load = useCallback(() => {
		const before = changes.current;
		// When a clock changed in the meantime, the answer can be older than the page.
		get(base).then(r => (changes.current === before ? setList(r.clocks) : load()), () => {
			// The table of a DM with an older app has no clocks. Then the pages look as before.
			setList(old => old || []);
		});
	}, [base]);
	const connected = usePartyEvents(partyId, {
		clocks: e => change(old => (e.op === "upsert" ? withClock(old, e.clock) : old.filter(c => c.id !== e.id))),
		party: e => {
			if (!e.deleted) load();
		},
	});
	// Live events of the time without a connection are gone, so this asks again with each new connection.
	useEffect(load, [load, connected]);

	return useMemo(() => {
		const send = async (request, apply) => {
			try {
				const answer = await request;
				change(old => apply(old, answer));
				return true;
			} catch (e) {
				toast(e.message, "error");
				return false;
			}
		};
		const keep = (old, answer) => withClock(old, answer.clock);
		return {
			list,
			add: fields => send(post(base, fields), keep),
			save: ({id, name, steps, visible}) => send(put(`${base}/${id}`, {name, steps, visible}), keep),
			move: (clock, by) => send(post(`${base}/${clock.id}/move`, {by}), keep),
			remove: clock => send(del(`${base}/${clock.id}`), old => old.filter(c => c.id !== clock.id)),
		};
	}, [list, base, change, toast]);
}
