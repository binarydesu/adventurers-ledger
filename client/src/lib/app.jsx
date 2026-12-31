// App-wide state: session, compendium, dice log, toasts, entity popovers, theme.
import {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState} from "react";
import {loadBundle} from "@backend";
import {get, post, storage} from "./api.js";
import {IN_SITE} from "./edition.js";
import {createIndex} from "@shared/engine/data-index.js";
import {rollDice} from "@shared/dice.js";
import {cutText, lineText} from "@shared/roll-table.js";
import {readRolls, saveRolls} from "./dice-store.js";
import {withRoll} from "./roll-log.js";
import {useSecretRolls} from "./secret-rolls.js";
import {useT} from "../i18n/index.js";

const AppContext = createContext(null);
/** The longest label of a roll, as the route `/rolls` takes it. */
const LABEL_MAX = 80;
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
	const rollTarget = useRef(null); // {partyId, characterId, partyName, dm, criticalRule}

	useEffect(() => {
		if (IN_SITE) return; // the 5etools site has its own switch
		document.documentElement.classList.toggle("night", Boolean(night));
		storage.set("ledger.night", night);
	}, [night]);

	/** `time` is how long the message stays, in ms. */
	const toast = useCallback((message, kind = "info", time = kind === "error" ? 7000 : 3500) => {
		const id = ++toastId;
		setToasts(t => [...t, {id, message, kind}]);
		setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), time);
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

	/** After a change on the server that starts a build: the page takes the new data as soon as they are ready. */
	const takeNewData = useCallback(() => {
		oldData.current = true;
		return reloadSession();
	}, [reloadSession]);
	const building = Boolean(idx) && BUILDING.has(session?.data);

	const [rollParty, setRollParty] = useState(null); // {id, name, dm}: the dice panel says who sees the rolls
	const [criticalRule, setCriticalRule] = useState(null); // the one of the open party or character, for the stat blocks
	const setRollTarget = useCallback(target => {
		rollTarget.current = target;
		setCriticalRule(target?.criticalRule || null);
		const next = target?.partyId ? {id: target.partyId, name: target.partyName || "", dm: target.dm === true} : null;
		setRollParty(now => (now?.id === next?.id && now?.name === next?.name && now?.dm === next?.dm ? now : next));
	}, []);

	const {isSecret, setSecret, readAgain: readSecretAgain} = useSecretRolls();
	const allSecret = Boolean(rollParty?.dm) && isSecret(rollParty.id);
	const setAllSecret = useCallback(on => {
		const id = rollTarget.current?.partyId;
		if (id) setSecret(id, on);
	}, [setSecret]);

	/** A file with settings was loaded. */
	const reloadSettings = useCallback(() => {
		setNight(storage.get("ledger.night", false));
		readSecretAgain();
		return reloadSession(); // it has the name of the player
	}, [reloadSession, readSecretAgain]);

	/**
	 * Roll dice: shared to the party log when a party target is set, otherwise local only. With `secret`, only the DM of
	 * the party sees the roll, also when the switch is off. The server ignores this for a player. `lines` are the lines of
	 * a roll table, [{min, max, text}]: the text of the one with the result is then the `text` of the roll.
	 */
	const roll = useCallback(async ({expression, label: long, kind = "other", mode = "normal", secret = false, lines}) => {
		const label = long && cutText(long, LABEL_MAX); // the server refuses a longer one, and the name of an action can be longer
		const target = rollTarget.current;
		try {
			let entry;
			if (target?.partyId) {
				const res = await post(`/api/parties/${target.partyId}/rolls`, {
					expression, label, kind, mode, characterId: target.characterId || undefined, secret: secret || isSecret(target.partyId), lines,
				});
				entry = {...res.roll, partyId: target.partyId};
			} else {
				const result = rollDice(expression, {mode});
				entry = {
					id: `local-${Date.now()}-${Math.random()}`, at: new Date().toISOString(), label, text: lineText(lines, result.total), kind, result,
					characterName: target?.characterName || null, local: true,
				};
			}
			setDiceLog(log => [entry, ...log.filter(e => e.id !== entry.id)].slice(0, 100));
			// On small screens the log would cover the page: show the result as a short message instead. A dialog covers the
			// log, so there the message comes too.
			const narrow = window.matchMedia?.("(max-width: 800px)").matches;
			if (narrow || document.querySelector(".modal")) {
				const total = entry.result?.total;
				const modeText = entry.result?.mode && entry.result.mode !== "normal" ? ` (${entry.result.mode})` : "";
				const hidden = entry.secret ? ` (${t("dice.secretRoll")})` : "";
				toast(`${label ? `${label}: ` : ""}${total ?? ""}${modeText}${hidden}${entry.text ? ` · ${entry.text}` : ""}`, "info");
			}
			if (!narrow) setDiceOpen(now => now || "last");
			return entry;
		} catch (e) {
			toast(e.message, "error");
			return null;
		}
	}, [toast, isSecret, t]);

	// On a phone or a tablet, the open log would cover the next page.
	useEffect(() => {
		const onRoute = () => {
			if (window.matchMedia?.("(max-width: 1100px), (pointer: coarse)").matches) setDiceOpen(false);
		};
		window.addEventListener("hashchange", onRoute);
		return () => window.removeEventListener("hashchange", onRoute);
	}, []);

	/** Put a roll of a party into the log: a new one, or one that the DM shows now. */
	const pushRoll = useCallback((entry, partyId) => setDiceLog(log => withRoll(log, {...entry, partyId}, 100)), []);

	/** Show a secret roll to the players. Returns the roll, or null when it failed. */
	const showRoll = useCallback(async (id, partyId) => {
		try {
			const res = await post(`/api/parties/${encodeURIComponent(partyId)}/rolls/${encodeURIComponent(id)}/show`);
			pushRoll(res.roll, partyId);
			toast(t("dice.shown"), "success");
			return res.roll;
		} catch (e) {
			toast(e.message, "error");
			return null;
		}
	}, [pushRoll, toast, t]);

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
		session, setSession, reloadSession, reloadSettings, idx, loadData, takeNewData, building, dataError, setIdx,
		toast, toasts, roll, pushRoll, showRoll, diceLog, setDiceLog, diceOpen, setDiceOpen, setRollTarget, criticalRule, rollParty, allSecret, setAllSecret,
		popover, setPopover, night, setNight,
	}), [session, reloadSession, reloadSettings, idx, loadData, takeNewData, building, dataError, toast, toasts, roll, pushRoll, showRoll, diceLog, diceOpen,
		setRollTarget, criticalRule, rollParty, allSecret, setAllSecret, popover, night]);

	return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
