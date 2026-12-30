// Initiative tracker for a table with real dice, for an online game, and for both at once. Every value can be typed.
// A die button rolls a value in the app instead. The DM runs the list. The players see a redacted live view
// and can send their own value.
import {useCallback, useEffect, useRef, useState} from "react";
import {get, put} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {usePageLoad} from "../lib/page-load.js";
import {useT} from "../i18n/index.js";
import {useMissedEvents, usePartyEvents} from "../lib/live.js";
import {InitSync} from "../lib/init-sync.js";
import {initDraft} from "../lib/init-draft.js";
import {holdPage} from "../lib/router.js";
import {changeHp} from "@shared/hp-change.js";
import {Confirm, PageWait} from "../components/ui.jsx";
import {DmTracker} from "../components/party/InitDm.jsx";
import {PlayerView} from "../components/party/InitPlayers.jsx";

/** The steps that the DM can take back in this browser tab, for each party. They stay while the DM looks at another page. */
const STEPS = new Map();
function stepsOf (id) {
	if (!STEPS.has(id)) STEPS.set(id, []);
	return STEPS.get(id);
}

/** How long a click on a link waits for the server before the page asks. */
const LEAVE_WAIT = 1500;

/** Asks before the DM leaves the page with a change that the server does not have. `open` says if there is one. */
function LeaveGuard ({open, sync}) {
	const t = useT();
	const [leaving, setLeaving] = useState(null); // how the DM goes on to the other page
	useEffect(() => {
		if (!open) return undefined;
		const onUnload = e => {
			e.preventDefault();
			e.returnValue = "";
		};
		window.addEventListener("beforeunload", onUnload);
		// With a connection, the last change is on the server at once, and nothing has to ask.
		const release = holdPage(async leave => {
			if (!sync.current || await sync.current.finish(LEAVE_WAIT)) leave();
			else setLeaving(() => leave);
		});
		return () => {
			window.removeEventListener("beforeunload", onUnload);
			release();
		};
	}, [open, sync]);
	// The connection is back while the question is open.
	useEffect(() => {
		if (leaving && !open) leaving();
	}, [leaving, open]);
	return leaving && open ? <Confirm action={t("init.leave")} message={t("init.leaveAsk")} onNo={() => setLeaving(null)} onYes={leaving} /> : null;
}

/** `sidekicks` comes from `useSidekicks`. */
export function Initiative ({party, sidekicks}) {
	const {toast, session} = useApp();
	const {id} = party;
	const userId = session.user.id;
	const master = party.role === "dm";
	const [init, setInit] = useState(null);
	const [net, setNet] = useState("saved");
	const [clash, setClash] = useState(null);
	const sync = useRef(null);
	const heard = useRef(0); // the number of live events, so that a late answer does not replace a newer list
	const load = useCallback(async () => {
		const before = heard.current;
		const {initiative} = await get(`/api/parties/${id}/initiative`);
		if (!master) return heard.current === before && setInit(initiative);
		sync.current?.receive(initiative);
	}, [id, master]);
	const {load: first, error} = usePageLoad(load);
	useEffect(() => {
		if (master) {
			const kept = initDraft(userId, id);
			sync.current = new InitSync({
				send: body => put(`/api/parties/${id}/initiative`, body),
				onShow: setInit, steps: stepsOf(id), keep: kept.keep, onClash: setClash, onState: setNet,
				onError: e => toast(e.message, "error"),
			});
			// The DM left the page before with a change that did not reach the server. It shows at once, also without a connection.
			const draft = kept.read();
			if (draft) sync.current.resume(draft);
		}
		first();
		return () => {
			sync.current?.close();
			sync.current = null;
		};
	}, [first, toast, master, id, userId]);
	const connected = usePartyEvents(id, {initiative: data => {
		heard.current++;
		if (sync.current) sync.current.receive(data);
		else if (!master) setInit(data);
	}});
	useMissedEvents(connected, () => load().catch(() => {}));
	const [, redraw] = useState(0);
	if (!init) return <PageWait error={error} retry={first} />;
	const cards = sidekicks.list || [];
	/** The hit points of a sidekick are at its card, so this is no change of the list. The new list comes from the server. */
	const sidekickHp = async (c, op, name) => {
		if (!await sidekicks.changeHp(c.npcId, op)) return;
		const next = changeHp(c, c.hpMax, op);
		const [hp, tempHp] = [c.hp - next.hp, (c.tempHp || 0) - next.tempHp];
		// A change of a player in the meantime stays.
		if (hp || tempHp) sync.current?.addStep(name, () => sidekicks.changeHp(c.npcId, {kind: "revert", hp, tempHp}));
		redraw(n => n + 1);
	};
	if (!master) return <PlayerView party={party} sidekicks={cards} init={init} />;
	const change = (fn, name) => sync.current?.change(fn, name);
	const undo = () => sync.current?.undo().then(() => redraw(n => n + 1));
	return <>
		<LeaveGuard open={Boolean(sync.current?.dirty)} sync={sync} />
		<DmTracker party={party} sidekicks={cards} sidekickHp={sidekickHp} init={init} change={change} undo={undo}
			lastStep={stepsOf(id).at(-1)?.name ?? null} net={net} clash={clash} onChoose={own => sync.current?.choose(own)} />
	</>;
}
