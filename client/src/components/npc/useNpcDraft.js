// The NPC that the form changes: the stored document, the texts of the fields, and saving and loading it. An NPC that exists saves itself.
import {useEffect, useMemo, useRef, useState} from "react";
import {get, post, put} from "../../lib/api.js";
import {TYPING, useAutosave} from "../../lib/use-autosave.js";
import {isChanged, npcForm, npcOf} from "../../lib/npc-form.js";

/**
 * `stored` is the NPC on the server, `form` has the texts of the fields, and `data` and `errors` are what they give. `set`
 * changes fields. An NPC that exists saves each change by itself, and `undo` goes back to the state at the start. `store`
 * makes a new one, and `reload` takes the stored version again. A failure is in `failed` ({message, conflict, gone}).
 * `onLoad` is for what the page keeps about the fields.
 */
export function useNpcDraft (npc, {onLoad, onSaved, onGone}) {
	const [doc, setDoc] = useState(npc); // the stored NPC. A new one has no id.
	const [start, setStart] = useState(() => npcForm(npc.data));
	const [form, setForm] = useState(start);
	const [opened, setOpened] = useState({form: start, data: npc.data}); // what "Undo changes" goes back to
	const [busy, setBusy] = useState(false);
	const [created, setCreated] = useState(false);
	const [failed, setFailed] = useState(null);
	const valid = useRef(new Map());
	const version = useRef(npc.version); // of the last answer, which can be ahead of `doc` for a moment
	const {npc: data, errors} = useMemo(() => npcOf(form, doc.data, start, valid.current), [form, doc, start]);
	const changed = isChanged(form, start);
	const wrong = Object.keys(errors).length > 0;
	const blocked = Boolean(failed?.conflict || failed?.gone);

	const refused = ({message, status}) => {
		setFailed({message, conflict: status === 409, gone: status === 404 && Boolean(doc.id)});
		if (status === 404 || status === 409) onGone();
	};
	const {state, queue} = useAutosave({
		send: async fields => {
			const res = await put(`/api/npcs/${doc.id}`, {version: version.current, data: fields.data});
			version.current = res.npc.version;
			return res;
		},
		onSaved: (fields, res) => {
			// The DM can type on while the answer comes.
			setDoc(res.npc);
			setStart(fields.form);
			setFailed(null);
			onSaved(res);
		},
		onError: ({code, message}) => refused({status: code, message}),
	});
	useEffect(() => {
		if (!doc.id || blocked) return;
		// A wrong field waits in the form, and with it everything that came after it.
		if (wrong) queue.cancel();
		else if (changed) queue.change({data, form}, TYPING);
		// eslint-disable-next-line react-hooks/exhaustive-deps -- only after a change of the fields or of what is stored
	}, [form, start, doc.id, blocked]);

	const set = part => {
		setForm(now => ({...now, ...(typeof part === "function" ? part(now) : part)}));
		setFailed(now => (now?.conflict || now?.gone ? now : null));
	};
	const load = next => {
		const fresh = npcForm(next.data);
		version.current = next.version;
		setDoc(next);
		setStart(fresh);
		setForm(fresh);
		setOpened({form: fresh, data: next.data});
		onLoad();
		setFailed(null);
	};
	const store = async () => {
		queue.cancel();
		setBusy(true);
		setFailed(null);
		try {
			const res = await post("/api/npcs", {data});
			version.current = res.npc.version;
			setDoc(res.npc);
			setStart(form);
			setOpened({form, data: res.npc.data});
			setCreated(true);
			onSaved(res);
		} catch (e) {
			refused(e);
		} finally {
			setBusy(false);
		}
	};
	// The stored data as it was, and not what the form gives for it: the form does not have every field.
	const undo = () => {
		setDoc(now => ({...now, data: opened.data}));
		setStart(opened.form);
		setForm(opened.form);
		setFailed(null);
		onLoad();
		queue.change(opened, 0);
	};
	const reload = async () => {
		try {
			load((await get(`/api/npcs/${doc.id}`)).npc);
		} catch (e) {
			setFailed({message: e.message, gone: e.status === 404});
		}
	};
	// After "Save" of a new NPC, the form says that it is stored.
	const shown = state || (created ? {status: "saved"} : null);
	return {
		stored: doc, start, form, set, data, errors, changed, busy, state: shown, failed, setFailed, store, reload, undo,
		canUndo: Boolean(doc.id) && !blocked && isChanged(form, opened.form), flush: queue.flush,
	};
}
