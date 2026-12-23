// Client-side character handling: loading, evaluating, saving (debounced, versioned).
import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {get, put, patch} from "./api.js";
import {evaluate} from "@shared/engine/evaluate.js";
import {repairItemRefs} from "@shared/engine/equipment.js";
import {pruneState} from "@shared/character.js";
import {useApp} from "./app.jsx";

export function computeSummary (res, char) {
	const s = res.sheet;
	const used = char.state?.resourcesUsed || {};
	return {
		level: s.totalLevel,
		classes: s.classes.map(c => `${c.name} ${c.level}${c.subclass ? ` (${c.subclass.shortName || c.subclass.name})` : ""}`).join(" / ").slice(0, 200),
		species: s.species?.name?.slice(0, 120) || "",
		hpMax: Math.max(0, Math.min(9999, s.hp.max)),
		ac: Math.max(0, Math.min(99, s.ac.value)),
		passivePerception: clamp(s.passives.perception, 0, 99),
		passiveInsight: clamp(s.passives.insight, 0, 99),
		passiveInvestigation: clamp(s.passives.investigation, 0, 99),
		initiative: clamp(s.initiative, -20, 40),
		speed: clamp(s.speed.walk || 0, 0, 999),
		spellDc: s.spellcasting.classes[0]?.dc ?? null,
		pending: Math.min(9999, res.pending),
		slots: s.spellcasting.slots.slice(0, 9),
		resources: s.resources.filter(r => !r.unlimited).slice(0, 20).map(r => ({name: String(r.name).slice(0, 80), max: Math.min(999, r.max), used: Math.min(999, used[r.id] || 0)})),
	};
}

function clamp (n, a, b) {
	return Math.max(a, Math.min(b, Number(n) || 0));
}

/** Source policy that applies to a character: its party's (if any) or its own. */
export function effectivePolicy (char, party) {
	return party?.sourcePolicy || char?.sourcePolicy || {mode: "all", list: []};
}

export function useCharacter (id) {
	const {idx, toast} = useApp();
	const [doc, setDoc] = useState(null); // {id, version, partyId, access, data}
	const [party, setParty] = useState(null);
	const [error, setError] = useState(null);
	const [saving, setSaving] = useState(false);
	const [unsaved, setUnsaved] = useState(false); // a save failed (offline, server down): retrying
	const pending = useRef({timer: null, payload: null, kind: null});
	const retry = useRef({timer: null, n: 0});
	const versionRef = useRef(0);

	const load = useCallback(async () => {
		setError(null);
		try {
			const res = await get(`/api/characters/${encodeURIComponent(id)}`);
			versionRef.current = res.character.version;
			setDoc(res.character);
			if (res.character.partyId) {
				const p = await get(`/api/parties/${res.character.partyId}`).catch(() => null);
				setParty(p?.party || null);
			} else setParty(null);
		} catch (e) {
			setError(e.message);
		}
	}, [id]);

	useEffect(() => {
		load();
	}, [load]);

	const policy = effectivePolicy(doc?.data, party);
	// Own items that are only an item reference in text (from the starting equipment of some data) read as
	// that item. The next save of the whole document stores them this way.
	const data = useMemo(() => (doc && idx ? repairItemRefs(doc.data, idx) : doc?.data), [doc, idx]);
	const result = useMemo(() => (data && idx ? evaluate(data, idx, {sourcePolicy: policy}) : null), [data, idx, policy]);

	const flush = useCallback(async () => {
		const p = pending.current;
		if (!p.payload) return;
		clearTimeout(p.timer);
		clearTimeout(retry.current.timer);
		const {kind, payload} = p;
		p.payload = null;
		p.kind = null;
		setSaving(true);
		try {
			if (kind === "full") {
				const res = await put(`/api/characters/${id}`, {...payload, version: versionRef.current});
				versionRef.current = res.character.version;
				setDoc(d => (d ? {...d, version: res.character.version} : d));
			} else {
				const res = await patch(`/api/characters/${id}/state`, payload);
				// Another window changed the character in between: load it, so that a later full save
				// does not overwrite that change with old data.
				if (res.version === versionRef.current + 1) versionRef.current = res.version;
				else if (!pending.current.payload) await load();
			}
			retry.current.n = 0;
			setUnsaved(false);
		} catch (e) {
			if (e.status === 409) {
				toast(e.message, "error");
				await load();
			} else if (!e.status || e.status >= 500 || e.status === 429) {
				// Offline or server trouble: keep the change and try again (also when the browser is online again).
				if (!pending.current.payload) {
					pending.current.payload = payload;
					pending.current.kind = kind;
				}
				setUnsaved(true);
				const wait = [2, 5, 10, 30, 60][Math.min(retry.current.n, 4)] * 1000;
				retry.current.n++;
				retry.current.timer = setTimeout(() => flush(), wait);
			} else toast(e.message, "error");
		} finally {
			setSaving(false);
		}
	}, [id, load, toast]);

	/** Update the character. kind "full" saves the whole document, "state" only play state. */
	const update = useCallback((changed, {kind = "full", delay} = {}) => {
		// The counters of a removed item, resource or companion go with it.
		const nextData = kind === "full" && changed.state ? {...changed, state: pruneState(changed.state, changed)} : changed;
		setDoc(d => (d ? {...d, data: nextData} : d));
		if (!idx) return;
		const res = evaluate(nextData, idx, {sourcePolicy: effectivePolicy(nextData, party)});
		const summary = computeSummary(res, nextData);
		const p = pending.current;
		const mergedKind = p.kind === "full" || kind === "full" ? "full" : "state";
		p.kind = mergedKind;
		p.payload = mergedKind === "full" ? {data: nextData, summary} : {state: nextData.state, summary};
		clearTimeout(p.timer);
		p.timer = setTimeout(flush, delay ?? (mergedKind === "full" ? 700 : 350));
	}, [idx, party, flush]);

	useEffect(() => {
		const onUnload = e => {
			const waiting = Boolean(pending.current.payload);
			flush();
			// Warn before leaving while a change is not saved yet.
			if (waiting) {
				e.preventDefault();
				e.returnValue = "";
			}
		};
		const onOnline = () => flush();
		window.addEventListener("beforeunload", onUnload);
		window.addEventListener("online", onOnline);
		return () => {
			window.removeEventListener("beforeunload", onUnload);
			window.removeEventListener("online", onOnline);
			clearTimeout(retry.current.timer);
			flush();
		};
	}, [flush]);

	return {doc, char: data || null, party, result, error, saving, unsaved, update, reload: load, flush, policy, readOnly: doc ? doc.access !== "owner" : true, canShop: Boolean(doc?.shop), canAddItems: doc ? doc.addItems !== false : true, canEditState: doc ? ["owner", "dm"].includes(doc.access) : false};
}
