// The NPC that the form changes: the stored document, the texts of the fields, and saving and loading it.
import {useMemo, useRef, useState} from "react";
import {get, post, put} from "../../lib/api.js";
import {isChanged, npcForm, npcOf} from "../../lib/npc-form.js";

/**
 * `stored` is the NPC on the server, `form` has the texts of the fields, and `data` and `errors` are what they give. `set` changes fields. `store` saves and
 * `reload` takes the stored version again. A failure is in `failed` ({message, conflict, gone}).
 * `onLoad` is for what the page keeps about the fields.
 */
export function useNpcDraft (npc, {onLoad, onSaved, onGone}) {
	const [doc, setDoc] = useState(npc); // the stored NPC. A new one has no id.
	const [start, setStart] = useState(() => npcForm(npc.data));
	const [form, setForm] = useState(start);
	const [busy, setBusy] = useState(false);
	const [saved, setSaved] = useState(false);
	const [failed, setFailed] = useState(null);
	const valid = useRef(new Map());
	const {npc: data, errors} = useMemo(() => npcOf(form, doc.data, start, valid.current), [form, doc, start]);
	const changed = isChanged(form, start);

	const set = part => {
		setForm(now => ({...now, ...(typeof part === "function" ? part(now) : part)}));
		setSaved(false);
		setFailed(now => (now?.conflict || now?.gone ? now : null));
	};
	const load = next => {
		const fresh = npcForm(next.data);
		setDoc(next);
		setStart(fresh);
		setForm(fresh);
		onLoad();
		setFailed(null);
	};
	const store = async ({asNew = false} = {}) => {
		setBusy(true);
		setFailed(null);
		try {
			const res = doc.id && !asNew ? await put(`/api/npcs/${doc.id}`, {version: doc.version, data}) : await post("/api/npcs", {data});
			// The DM can type on while the answer comes.
			setDoc(res.npc);
			setStart(form);
			setSaved(true);
			onSaved(res);
		} catch (e) {
			setFailed({message: e.message, conflict: e.status === 409, gone: e.status === 404 && Boolean(doc.id)});
			if (e.status === 404 || e.status === 409) onGone();
		} finally {
			setBusy(false);
		}
	};
	const reload = async () => {
		try {
			load((await get(`/api/npcs/${doc.id}`)).npc);
		} catch (e) {
			setFailed({message: e.message, gone: e.status === 404});
		}
	};
	return {stored: doc, start, form, set, data, errors, changed, busy, saved, failed, setFailed, store, reload};
}
