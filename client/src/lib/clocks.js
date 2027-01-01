// The clocks of a party for its pages. A player gets only the visible ones.
import {useMemo} from "react";
import {del, post, put} from "./api.js";
import {useApp} from "./app.jsx";
import {usePartyList} from "./party-list.js";

/** An answer and a live update can arrive in any order, so only a newer clock replaces the shown one. */
function withClock (list, clock) {
	const old = list.find(c => c.id === clock.id);
	if (!old) return [...list, clock].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
	return clock.version < old.version ? list : list.map(c => (c === old ? clock : c));
}

/** `list` is null until the first answer. The changes are for the DM. They return whether it worked. */
export function useClocks (partyId) {
	const {toast} = useApp();
	const {list, base, change} = usePartyList(partyId, "clocks", (old, e) => withClock(old, e.clock));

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
			/** As `save`, but a failure comes to the caller: the form of a clock saves itself and says so there. */
			store: async ({id, name, steps, visible}) => {
				const answer = await put(`${base}/${id}`, {name, steps, visible});
				change(old => keep(old, answer));
			},
			move: (clock, by) => send(post(`${base}/${clock.id}/move`, {by}), keep),
			remove: clock => send(del(`${base}/${clock.id}`), old => old.filter(c => c.id !== clock.id)),
		};
	}, [list, base, change, toast]);
}
