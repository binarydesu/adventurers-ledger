// The sidekicks of a party for its pages. The DM gets all of them, and a player only the ones that the DM shares.
import {useMemo} from "react";
import {post, put} from "./api.js";
import {useApp} from "./app.jsx";
import {usePartyList} from "./party-list.js";

/** An answer and a live update can arrive in any order, so only a newer card replaces the shown one. */
const newer = (list, card) => list.map(x => (x.id === card.id && card.version >= x.version ? card : x));
function withCard (list, card) {
	if (list.some(x => x.id === card.id)) return newer(list, card);
	return [...list, card].sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
}

/** `list` is null until the first answer. The changes return true, false without an answer, or null when the server refuses. */
export function useSidekicks (partyId) {
	const {toast} = useApp();
	const {list, base, change} = usePartyList(partyId, "sidekicks", (old, e) => withCard(old, e.sidekick));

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
			changeHp: (id, {kind, n, hp, tempHp}) => send(post(`${base}/${id}/hp`, {kind, n, hp, tempHp})),
			share: (id, sharedWith) => send(put(`${base}/${id}`, {sharedWith})),
		};
	}, [list, base, change, toast]);
}
