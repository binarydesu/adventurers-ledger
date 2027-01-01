// A thing that exists saves itself. These are the parts of the forms that do so. The queue is lib/autosave.js.
import {useEffect, useRef, useState} from "react";
import {createAutosave} from "./autosave.js";
import {useApp} from "./app.jsx";
import {useT} from "../i18n/index.js";

/** How long a form waits for more input while the user types. A list or a checkbox saves at once. */
export const TYPING = 800;

/** Sends what waits when the page goes to the background or away, and when the connection is back. */
export function useFlushOnLeave (queue) {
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
			flush(); // another page of the app, or the form closes
		};
	}, [queue]);
}

/**
 * The queue of one form. `send(fields)`, `onSaved(fields, result)` and `onError(error)` are those of the newest render.
 * A failure also shows as a toast, because the form can be closed when it comes.
 */
export function useAutosave ({send, onSaved, onError}) {
	const t = useT();
	const {toast} = useApp();
	const [state, setState] = useState(null);
	const latest = useRef();
	latest.current = {send, onSaved, onError};
	const [queue] = useState(() => createAutosave({
		send: fields => latest.current.send(fields),
		onSaved: (...args) => latest.current.onSaved?.(...args),
		onState: next => {
			setState(next);
			if (next.status !== "error") return;
			toast(t("common.notSavedBecause", {reason: next.message}), "error");
			latest.current.onError?.(next);
		},
	}));
	useFlushOnLeave(queue);
	return {state, queue};
}

/**
 * The form of a record that exists. `record` is it as it is stored now, and `values` has what the user typed on top, so that
 * a change from elsewhere to another field stays. `problemOf(key, value)` says why a value cannot be saved, or null: such a
 * value waits in the form. `send(record)` stores the whole record.
 */
export function useRecordSave ({record, problemOf, send}) {
	const [start] = useState(record);
	const [edits, setEdits] = useState({});
	const typed = useRef(edits);
	const stored = useRef(record);
	stored.current = record;
	const good = () => Object.fromEntries(Object.entries(typed.current).filter(([key, value]) => !problemOf(key, value)));
	const {state, queue} = useAutosave({send: () => send({...stored.current, ...good()})});

	const change = (part, delay = TYPING) => {
		typed.current = {...typed.current, ...part};
		setEdits(typed.current);
		Object.keys(part).filter(key => problemOf(key, part[key])).forEach(queue.hold);
		const ready = good();
		if (Object.keys(ready).length) queue.change(ready, delay);
	};
	const undo = () => change(Object.fromEntries(Object.keys(typed.current).map(key => [key, start[key]])), 0);
	const values = {...record, ...edits};
	return {
		values,
		change,
		undo,
		canUndo: Object.keys(edits).some(key => edits[key] !== start[key]),
		state,
		problem: Object.entries(edits).map(([key, value]) => problemOf(key, value)).find(Boolean) || null,
		flush: queue.flush,
	};
}
