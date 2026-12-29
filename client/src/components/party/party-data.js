// The data of the page of a party: loaded once, then kept up to date by the live events.
import {useCallback, useEffect, useRef, useState} from "react";
import {get} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {usePageLoad} from "../../lib/page-load.js";
import {useT} from "../../i18n/index.js";
import {navigate, parseHash} from "../../lib/router.js";
import {useMissedEvents, usePartyEvents} from "../../lib/live.js";
import {withRoll} from "../../lib/roll-log.js";
import {isRunning} from "@shared/initiative.js";

/**
 * {party, log, treasury, fight} of the party, `fight` for a running fight, with the setters that the page needs.
 * `load` asks the server again. `connected` says whether the live events arrive.
 */
export function usePartyData (id) {
	const t = useT();
	const {toast, pushRoll} = useApp();
	const [party, setParty] = useState(null);
	const [log, setLog] = useState([]);
	const [fight, setFight] = useState(false);
	const [treasury, setTreasury] = useState(null);
	// A live update or a response may arrive late: only a newer version replaces the shown one.
	const showTreasury = useCallback(next => setTreasury(cur => (cur && next.version < cur.version ? cur : next)), []);
	// Live events that arrive while an answer is on its way go on top of it, because the answer can be older.
	const loads = useRef(new Set());
	const live = useCallback(apply => {
		for (const late of loads.current) late.push(apply);
		apply();
	}, []);
	const {load, error} = usePageLoad(useCallback(async () => {
		const late = [];
		loads.current.add(late);
		try {
			const [p, l, tr, i] = await Promise.all(["", "/log", "/treasury", "/initiative"].map(part => get(`/api/parties/${id}${part}`)));
			setParty(p.party);
			setLog(l.log.slice().reverse());
			showTreasury(tr.treasury);
			setFight(isRunning(i.initiative));
			for (const apply of late) apply();
		} finally {
			loads.current.delete(late);
		}
	}, [id, showTreasury]));
	useEffect(() => {
		load();
	}, [load]);
	const changeMember = e => member => (member.characterId === e.id
		? {...member, name: e.name, summary: e.summary, state: e.state, level: e.level ?? member.level, ...e.look}
		: member);
	const addRoll = entry => setLog(l => withRoll(l, entry, 200));
	const connected = usePartyEvents(id, {
		character: e => live(() => setParty(p => (p ? {...p, members: p.members.map(changeMember(e))} : p))),
		roll: e => {
			live(() => addRoll(e));
			pushRoll(e, id);
		},
		party: e => {
			if (e.gone) toast(t("table.gone", {party: e.gone}));
			// The user can be on the way to another page already.
			if (!e.deleted) load();
			else if (parseHash(window.location.hash).params.id === id) navigate("/parties");
		},
		treasury: showTreasury,
		initiative: data => live(() => setFight(isRunning(data))),
	});
	useMissedEvents(connected, load);
	return {party, setParty, log, addRoll, treasury, showTreasury, fight, load, error, connected};
}
