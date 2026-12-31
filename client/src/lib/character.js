// Client-side character handling: loading, evaluating, saving. A save sends only the fields that changed (save-queue.js).
import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {del, get, patch} from "./api.js";
import {SaveQueue, makeSender} from "./save-queue.js";
import {useMonsterStat} from "./monster-stats.js";
import {computeSummary} from "./summary.js";
import {evaluate} from "@shared/engine/evaluate.js";
import {repairItemRefs} from "@shared/engine/equipment.js";
import {hasPack, unpackClaimed} from "@shared/engine/packs.js";
import {pruneState} from "@shared/character.js";
import {diffFields, sameValue} from "@shared/character-fields.js";
import {levelIsReady, mayReach} from "@shared/leveling.js";
import {useT} from "../i18n/index.js";
import {useApp} from "./app.jsx";

/** The initiative bonus of a member of a party. With proficiency dice, it is a text such as "+3+1d4". */
export function memberInitiative (party, member) {
	return (party.variants?.proficiency === "dice" && member?.summary?.initiativeDice) || member?.summary?.initiative || 0;
}

/**
 * What the player needs to know about the next level: the rule of the party (null when the player is free), the
 * highest level that is open, and whether the level-up button lights up. The DM is free with own characters.
 */
function levelingOf (id, char, party, idx) {
	const rule = party && party.role !== "dm" ? party.leveling || null : null;
	const steps = party?.leveling?.steps || idx?.levelXp?.[char?.ruleset] || null;
	const granted = party?.members.find(m => m.characterId === id)?.granted ?? null;
	const now = {leveling: rule, granted, level: char?.levels?.length || 0, xp: char?.state?.xp ?? null};
	const byXp = party?.leveling?.mode === "xp";
	return {rule, steps, byXp, level: now.level, xp: now.xp, max: mayReach(now), ready: levelIsReady({...now, steps}), ownXp: !(byXp && rule)};
}

/**
 * The rules that apply to a character: the allowed sources of its party (if any) or its own, and the variants of the rules
 * that the party plays.
 */
export function effectivePolicy (char, party) {
	const policy = party?.sourcePolicy || char?.sourcePolicy || {mode: "all", list: []};
	return party?.variants ? {...policy, variants: party.variants} : policy;
}

/**
 * After a character joined a party: its books can change the values, so the summary that the others see is saved
 * again. Returns the data of the character.
 */
export const refreshSummary = (id, party, idx) => changeStored(id, party, idx, data => data);

/** Changes a stored character that no page has open: `change(data)` gives the new data. Returns it. */
async function changeStored (id, party, idx, change) {
	const path = `/api/characters/${encodeURIComponent(id)}`;
	const {character: {data, version}} = await get(path);
	const next = change(data);
	const changes = diffFields(data, next).map(c => ({...c, age: 0}));
	const summary = computeSummary(evaluate(next, idx, {sourcePolicy: effectivePolicy(next, party)}), next);
	await patch(path, {sender: makeSender(), version, changes, summary});
	return next;
}

/**
 * Runs `claim()`, which takes `entry` out of the treasury for a character. A pack then comes as single items, as all new
 * equipment. The treasury does not know what a pack holds, so this is a second save. Without it, the pack stays whole, and
 * the sheet can unpack it.
 */
export async function claimUnpacked (id, party, idx, entry, claim) {
	if (!hasPack(idx, entry)) return claim();
	const {character: {data: before}} = await get(`/api/characters/${encodeURIComponent(id)}`);
	const res = await claim();
	await changeStored(id, party, idx, data => unpackClaimed(before, data, idx)).catch(e => console.warn(e));
	return res;
}

/** `refreshSummary` for a character that is in the party now. An error of it does not undo that. Returns the character, or null. */
export const afterJoin = (id, party, idx) => refreshSummary(id, party, idx).catch(() => null);

/** A stored character and its result as the sheet shows them, with the allowed sources of its party. */
export async function loadEvaluated (id, idx) {
	const {character} = await get(`/api/characters/${encodeURIComponent(id)}`);
	const party = character.partyId ? (await get(`/api/parties/${character.partyId}`)).party : null;
	const char = repairItemRefs(character.data, idx);
	return {char, result: evaluate(char, idx, {sourcePolicy: effectivePolicy(char, party)})};
}

/** So long does a new page wait for the party of its character. A party that comes later moves what is already there. */
const PARTY_WAIT_MS = 1500;
const LATE = Symbol("late");
const lateIn = ms => new Promise(resolve => {
	setTimeout(() => resolve(LATE), ms);
});

/** The changes that wait for the server, for each character of this tab. A page takes over what the last page left. */
const queues = new Map();

function queueOf (id) {
	if (!queues.has(id)) queues.set(id, new SaveQueue(body => patch(`/api/characters/${encodeURIComponent(id)}`, body)));
	return queues.get(id);
}

export function useCharacter (id) {
	const {idx, toast} = useApp();
	const t = useT();
	const [doc, setDoc] = useState(null); // {id, version, partyId, access, data}
	const [party, setParty] = useState(null);
	const [partyKnown, setPartyKnown] = useState(false);
	const [error, setError] = useState(null);
	const [saving, setSaving] = useState(false);
	const [unsaved, setUnsaved] = useState(false); // a save failed (offline, server down): retrying
	const [conflicts, setConflicts] = useState([]); // values that got lost, for the player to see
	const queue = queueOf(id);
	// The newest document, also before React has drawn it. All changes start from it.
	const current = useRef(null);
	const show = useCallback(next => {
		current.current = next;
		setDoc(next);
	}, []);

	const load = useCallback(async () => {
		setError(null);
		try {
			const {answers} = queue;
			const res = await get(`/api/characters/${encodeURIComponent(id)}`);
			const {partyId} = res.character;
			const asked = partyId ? get(`/api/parties/${partyId}`).then(p => p.party).catch(() => null) : Promise.resolve(null);
			// The party decides what the page shows above the values, so both come together.
			const early = current.current?.id === id ? LATE : await Promise.race([asked, lateIn(PARTY_WAIT_MS)]);
			// A save was confirmed in between, and its answer is newer: read again.
			if (!queue.loaded(res.character.version, answers)) return void load();
			show({...res.character, data: queue.overlay(res.character.data)});
			setParty(early === LATE ? await asked : early);
			setPartyKnown(true);
		} catch (e) {
			setError(e.message);
		}
	}, [id, queue, show]);

	useEffect(() => {
		load();
	}, [load]);

	const ownPolicy = doc?.data?.sourcePolicy;
	const policy = useMemo(() => effectivePolicy({sourcePolicy: ownPolicy}, party), [ownPolicy, party]);
	// Own items that are only an item reference in text (from the starting equipment of some data) read as
	// that item. The next change of the character stores them this way.
	const data = useMemo(() => (doc && idx ? repairItemRefs(doc.data, idx) : doc?.data), [doc, idx]);
	const result = useMemo(() => (data && idx ? evaluate(data, idx, {sourcePolicy: policy}) : null), [data, idx, policy]);
	// The stat block of the Wild Shape form, as soon as it is there. `shown` is the result with the body of the form.
	const {stat} = useMonsterStat(data?.state?.wildShape?.form || null);
	const formOf = useCallback(({state}) => (stat && state?.wildShape?.form === stat.k ? stat : null), [stat]);
	const form = data ? formOf(data) : null;
	const shown = useMemo(() => (form && idx ? evaluate(data, idx, {sourcePolicy: policy, form}) : result), [form, data, idx, policy, result]);
	/** What the party sees of the character. */
	const summaryOf = useCallback(next => (
		computeSummary(evaluate(next, idx, {sourcePolicy: effectivePolicy(next, party), form: formOf(next)}), next)
	), [idx, party, formOf]);
	// A new form comes before its stat block. The party gets the values of the form when it is there.
	const isFormDue = useRef(false);
	useEffect(() => {
		if (!form || !isFormDue.current) return;
		isFormDue.current = false;
		Object.assign(queue, {summary: summaryOf(current.current.data), summaryDue: true});
		queue.plan(350);
	}, [form, queue, summaryOf]);

	/** The DM changed the party, for example the levels that are open. */
	const {partyId} = doc || {};
	const reloadParty = useCallback(async () => {
		if (partyId) await get(`/api/parties/${partyId}`).then(p => setParty(p.party)).catch(() => {});
	}, [partyId]);

	// What the queue tells the page. It always sees the newest render.
	const page = useRef(null);
	page.current = {
		onState: () => {
			setSaving(Boolean(queue.active));
			setUnsaved(queue.unsaved);
		},
		onAnswer: res => {
			setUnsaved(queue.unsaved);
			if (current.current) {
				const next = res.data ? queue.overlay({...res.data}) : current.current.data;
				show({...current.current, version: queue.version, data: next});
				if (res.data && idx) {
					// The document now has changes of others too, so the summary for the party can be different.
					const summary = summaryOf(next);
					if (!sameValue(summary, res.summary)) Object.assign(queue, {summary, summaryDue: true});
				}
			}
			if (res.notices.length) setConflicts(list => [...list, ...res.notices].slice(-20));
			if (queue.seen > queue.version) load();
		},
		onError: e => {
			setUnsaved(queue.unsaved);
			toast(e.message, "error");
			// The server does not take changes from this user any more: show what it has.
			if (!queue.unsaved) load();
		},
	};
	useEffect(() => {
		const listener = {
			onState: () => page.current.onState(),
			onAnswer: res => page.current.onAnswer(res),
			onError: e => page.current.onError(e),
		};
		queue.listener = listener;
		page.current.onState();
		return () => {
			// The page is gone. The queue goes on without it and says only what the player must know.
			queue.listener = {
				onAnswer: res => res.notices.length && toast(t("conflict.toast"), "error"),
				onError: e => toast(e.message, "error"),
			};
			queue.flush();
		};
	}, [queue, t, toast]);

	/** Update the character. kind "state" changes only the play state. */
	const update = useCallback((changed, {kind = "full", delay} = {}) => {
		const now = current.current;
		if (!now) return;
		// The counters of a removed item, resource or companion go with it.
		const next = kind === "state" ? {...now.data, state: changed.state} : changed.state ? {...changed, state: pruneState(changed.state, changed)} : changed;
		show({...now, data: next});
		if (!idx) return;
		const changes = diffFields(now.data, next);
		if (!changes.length) return;
		queue.add(changes);
		queue.summary = summaryOf(next);
		isFormDue.current = Boolean(next.state?.wildShape && !formOf(next));
		queue.plan(delay ?? (kind === "full" ? 700 : 350));
	}, [idx, queue, show, summaryOf, formOf]);

	/** Another writer changed the character: `version` is what a live event of the party named. */
	const changedTo = useCallback(version => {
		queue.seen = Math.max(queue.seen, version);
		// The event of an own save arrives before its answer. The answer then compares the versions.
		if (version > queue.version && !queue.active) load();
	}, [queue, load]);

	useEffect(() => {
		const onUnload = e => {
			const waiting = queue.waiting.size > 0;
			queue.flush();
			// Warn before leaving while a change is not saved yet.
			if (waiting) {
				e.preventDefault();
				e.returnValue = "";
			}
		};
		const onOnline = () => queue.flush();
		window.addEventListener("beforeunload", onUnload);
		window.addEventListener("online", onOnline);
		return () => {
			window.removeEventListener("beforeunload", onUnload);
			window.removeEventListener("online", onOnline);
		};
	}, [queue]);

	const discard = useCallback(() => queue.discard(() => del(`/api/characters/${encodeURIComponent(id)}?final=1`)), [queue, id]);

	const clearConflicts = useCallback(() => setConflicts([]), []);
	/** Values that got lost at the table of another browser (static edition). */
	const addConflicts = useCallback(list => setConflicts(now => [...now, ...list].slice(-20)), []);
	return {
		doc, addConflicts, char: data || null, party, partyKnown, reloadParty, leveling: levelingOf(id, data, party, idx), result, shown, error, reload: load,
		saving, unsaved, conflicts, clearConflicts, update, discard, changedTo, policy,
		readOnly: doc ? doc.access !== "owner" : true,
		canShop: Boolean(doc?.shop),
		canAddItems: doc ? doc.addItems !== false : true,
		canEditState: doc ? ["owner", "dm"].includes(doc.access) : false,
	};
}
