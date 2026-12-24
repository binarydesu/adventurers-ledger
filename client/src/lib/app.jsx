// App-wide state: session, compendium, dice log, toasts, entity popovers, theme.
import {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState} from "react";
import {loadBundle} from "@backend";
import {get, post, storage} from "./api.js";
import {IN_SITE} from "./edition.js";
import {createIndex} from "@shared/engine/data-index.js";
import {rollDice} from "@shared/dice.js";
import {readRolls, saveRolls} from "./dice-store.js";
import {useT} from "../i18n/index.js";

const AppContext = createContext(null);
/** The states of the server data that end by themselves. */
const BUILDING = new Set(["starting", "loading", "refreshing"]);

export function useApp () {
	return useContext(AppContext);
}

let toastId = 0;

export function AppProvider ({children}) {
	const t = useT();
	const [session, setSession] = useState(null);
	const [idx, setIdx] = useState(null);
	const [dataError, setDataError] = useState(null);
	const [toasts, setToasts] = useState([]);
	const [diceLog, setDiceLog] = useState([]);
	const [diceOpen, setDiceOpen] = useState(false); // false, "last" (the newest roll only) or "all"
	const [popover, setPopover] = useState(null);
	const [night, setNight] = useState(() => storage.get("ledger.night", window.matchMedia?.("(prefers-color-scheme: dark)").matches || false));
	const rollTarget = useRef(null); // {partyId, characterId, partyName}

	useEffect(() => {
		if (IN_SITE) return; // the 5etools site has its own switch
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
			setIdx(createIndex(await loadBundle()));
		} catch (e) {
			setDataError(e.message);
		}
	}, []);

	useEffect(() => {
		reloadSession();
	}, [reloadSession]);

	// While the server builds the data, ask again until it is done. During a refresh the data from before are there, so
	// the page starts with them and takes the new ones after the build.
	const oldData = useRef(false);
	useEffect(() => {
		if (!session?.user || session.user.mustChangePassword) return undefined;
		const {data} = session;
		if (data === "ready" && (!idx || oldData.current)) {
			oldData.current = false;
			loadData();
		}
		if (data === "refreshing" && !idx) {
			oldData.current = true;
			loadData();
		}
		if (!idx) setDataError(data === "error" ? t("data.failed") : null);
		if (!BUILDING.has(data) || (idx && !oldData.current)) return undefined;
		const timer = setTimeout(() => get("/api/session").then(setSession, () => setSession(s => ({...s}))), 1500);
		return () => clearTimeout(timer);
	}, [session, idx, loadData, t]);

	const [rollParty, setRollParty] = useState(null); // {id, name}: the dice panel says who sees the rolls
	const setRollTarget = useCallback(target => {
		rollTarget.current = target;
		const next = target?.partyId ? {id: target.partyId, name: target.partyName || ""} : null;
		setRollParty(now => (now?.id === next?.id && now?.name === next?.name ? now : next));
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
			} else setDiceOpen(now => now || "last");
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

	// The log stays over a reload of this tab, for the same user only.
	const userId = session?.user?.id ?? null;
	const logOf = useRef(null);
	useEffect(() => {
		if (logOf.current !== userId) {
			logOf.current = userId;
			setDiceLog(userId == null ? [] : readRolls(userId));
		} else if (userId != null) saveRolls(userId, diceLog);
	}, [userId, diceLog]);

	const value = useMemo(() => ({
		session, setSession, reloadSession, idx, loadData, dataError, setIdx,
		toast, toasts, roll, pushRoll, diceLog, setDiceLog, diceOpen, setDiceOpen, setRollTarget, rollParty,
		popover, setPopover, night, setNight,
	}), [session, reloadSession, idx, loadData, dataError, toast, toasts, roll, pushRoll, diceLog, diceOpen, setRollTarget, rollParty, popover, night]);

	return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
