// The settings of a party save themselves. This has the values that the form shows until they are stored.
import {useEffect, useRef, useState} from "react";
import {put} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {createAutosave} from "../../lib/autosave.js";
import {refreshSummary} from "../../lib/character.js";
import {sourcesProblem} from "../sources/SourcePicker.jsx";

/** How long the page waits for more input: while the DM types, and while the DM ticks books. The players see each save. */
const DELAYS = {name: 800, sourcePolicy: 800};

/** Why a value cannot be saved yet, or null. */
function problemOf (t, key, value) {
	if (key === "name") return value.trim() ? null : t("party.nameMissing");
	return key === "sourcePolicy" ? sourcesProblem(t, value) : null;
}

const without = (object, keys) => Object.fromEntries(Object.entries(object).filter(([key]) => !keys.includes(key)));

/** Sends what waits when the page goes to the background or away, and when the connection is back. */
function useFlushOnLeave (queue) {
	useEffect(() => {
		const flush = () => queue.flush();
		const onHidden = () => document.visibilityState === "hidden" && flush();
		const onUnload = e => {
			if (!queue.waiting()) return;
			flush();
			// The browser asks before a change is lost.
			e.preventDefault();
			e.returnValue = "";
		};
		window.addEventListener("beforeunload", onUnload);
		window.addEventListener("pagehide", flush);
		window.addEventListener("online", flush);
		document.addEventListener("visibilitychange", onHidden);
		return () => {
			window.removeEventListener("beforeunload", onUnload);
			window.removeEventListener("pagehide", flush);
			window.removeEventListener("online", flush);
			document.removeEventListener("visibilitychange", onHidden);
			flush(); // another page of the app
		};
	}, [queue]);
}

/**
 * `saved` is the party as it is stored. `party` has the changes that are not stored yet on top, so that a live change of the
 * party keeps what the DM typed. `state` and `problem` say what the page tells the DM.
 */
export function useSettingsSave (saved, onParty) {
	const t = useT();
	const {toast, idx} = useApp();
	const [edits, setEdits] = useState({});
	const [state, setState] = useState(null);
	const counted = useRef(JSON.stringify(saved.variants || null)); // the variants that the values in the list of the party have
	const nameFocus = useRef(false);

	/** The list of the party shows the values with new variants before the players open their sheets. A failure costs only that. */
	const refreshMembers = async party => {
		const now = JSON.stringify(party.variants || null);
		if (now === counted.current || !idx) return;
		counted.current = now;
		for (const m of party.members) await refreshSummary(m.characterId, party, idx).catch(() => {});
	};
	const onSaved = (fields, {party}, waiting) => {
		onParty(cur => ({...cur, ...party}));
		// A field that the DM changed again keeps the newer value. The name stays as typed while the DM is in its field,
		// because the stored name has no spaces at its ends.
		const stored = (cur, key) => !(key in waiting) && cur[key] === fields[key] && !(key === "name" && nameFocus.current);
		setEdits(cur => without(cur, Object.keys(fields).filter(key => stored(cur, key))));
		refreshMembers(party);
	};
	const onState = next => {
		setState(next);
		if (next.status !== "error") return;
		toast(t("party.notSaved", {reason: next.message}), "error");
		setEdits(cur => without(cur, next.dropped));
	};
	// The queue lives as long as the page, so it calls the functions of the newest render.
	const latest = useRef();
	latest.current = {onSaved, onState};
	const [queue] = useState(() => createAutosave({
		send: fields => put(`/api/parties/${saved.id}`, fields),
		onSaved: (...args) => latest.current.onSaved(...args),
		onState: next => latest.current.onState(next),
	}));
	useFlushOnLeave(queue);

	const change = part => {
		const [[key, value]] = Object.entries(part);
		if (key === "name") nameFocus.current = true;
		setEdits(cur => ({...cur, ...part}));
		if (problemOf(t, key, value)) queue.hold(key);
		else queue.change(part, DELAYS[key] || 0);
	};
	const nameDone = () => {
		nameFocus.current = false;
		if (queue.waiting()) queue.flush();
		else setEdits(cur => (cur.name != null && !problemOf(t, "name", cur.name) ? without(cur, ["name"]) : cur));
	};
	const problem = Object.entries(edits).map(([key, value]) => problemOf(t, key, value)).find(Boolean) || null;
	return {party: {...saved, ...edits}, change, state, problem, flush: queue.flush, nameDone, cancel: queue.cancel};
}
