// App-wide state: session, compendium, dice log, toasts, entity popovers, theme.
import {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState} from "react";
import {get, post, storage} from "./api.js";
import {createIndex} from "@shared/engine/data-index.js";
import {rollDice} from "@shared/dice.js";

const AppContext = createContext(null);

export function useApp () {
	return useContext(AppContext);
}

let toastId = 0;

export function AppProvider ({children}) {
	const [session, setSession] = useState(null);
	const [idx, setIdx] = useState(null);
	const [dataError, setDataError] = useState(null);
	const [toasts, setToasts] = useState([]);
	const [diceLog, setDiceLog] = useState([]);
	const [diceOpen, setDiceOpen] = useState(false);
	const [popover, setPopover] = useState(null);
	const [night, setNight] = useState(() => storage.get("ledger.night", window.matchMedia?.("(prefers-color-scheme: dark)").matches || false));
	const rollTarget = useRef(null); // {partyId, characterId, partyName}

	useEffect(() => {
		document.documentElement.classList.toggle("night", Boolean(night));
		storage.set("ledger.night", night);
	}, [night]);

	const toast = useCallback((message, kind = "info") => {
		const id = ++toastId;
		setToasts(t => [...t, {id, message, kind}]);
		setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), kind === "error" ? 7000 : 3500);
	}, []);

	const reloadSession = useCallback(async () => {
		try {
			const s = await get("/api/session");
			setSession(s);
			return s;
		} catch (e) {
			// No answer at all (offline, server down) is not the same as "not signed in".
			setSession({user: null, error: e.message, unreachable: !e.status});
			return null;
		}
	}, []);

	const loadData = useCallback(async () => {
		setDataError(null);
		try {
			const res = await fetch("/api/data/compendium", {credentials: "same-origin", headers: {"X-Requested-With": "ledger"}});
			if (!res.ok) {
				const body = await res.json().catch(() => ({}));
				throw new Error(body.message || res.statusText);
			}
			const bundle = await res.json();
			setIdx(createIndex(bundle));
		} catch (e) {
			setDataError(e.message);
		}
	}, []);

	useEffect(() => {
		reloadSession();
	}, [reloadSession]);

	useEffect(() => {
		if (session?.user && !session.user.mustChangePassword && session.data === "ready" && !idx) loadData();
	}, [session, idx, loadData]);

	const setRollTarget = useCallback(target => {
		rollTarget.current = target;
	}, []);

	/** Roll dice: shared to the party log when a party target is set, otherwise local only. */
	const roll = useCallback(async ({expression, label, kind = "other", mode = "normal", secret = false}) => {
		const target = rollTarget.current;
		try {
			let entry;
			if (target?.partyId) {
				const res = await post(`/api/parties/${target.partyId}/rolls`, {expression, label, kind, mode, characterId: target.characterId || undefined, secret});
				entry = res.roll;
			} else {
				const result = rollDice(expression, {mode});
				entry = {id: `local-${Date.now()}-${Math.random()}`, at: new Date().toISOString(), label, kind, result, characterName: target?.characterName || null, local: true};
			}
			setDiceLog(log => [entry, ...log.filter(e => e.id !== entry.id)].slice(0, 100));
			// On small screens the log would cover the page: show the result as a short message instead.
			if (window.matchMedia?.("(max-width: 800px)").matches) {
				const total = entry.result?.total;
				toast(`${label ? `${label}: ` : ""}${total ?? ""}${entry.result?.mode && entry.result.mode !== "normal" ? ` (${entry.result.mode})` : ""}`, "info");
			} else setDiceOpen(true);
			return entry;
		} catch (e) {
			toast(e.message, "error");
			return null;
		}
	}, [toast]);

	useEffect(() => {
		const onRoute = () => {
			if (window.matchMedia?.("(max-width: 800px)").matches) setDiceOpen(false);
		};
		window.addEventListener("hashchange", onRoute);
		return () => window.removeEventListener("hashchange", onRoute);
	}, []);

	const pushRoll = useCallback(entry => {
		setDiceLog(log => (log.some(e => e.id === entry.id) ? log : [entry, ...log].slice(0, 100)));
	}, []);

	const value = useMemo(() => ({
		session, setSession, reloadSession, idx, loadData, dataError, setIdx,
		toast, toasts, roll, pushRoll, diceLog, setDiceLog, diceOpen, setDiceOpen, setRollTarget, rollTarget,
		popover, setPopover, night, setNight,
	}), [session, reloadSession, idx, loadData, dataError, toast, toasts, roll, pushRoll, diceLog, diceOpen, setRollTarget, popover, night]);

	return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
