// The stat blocks of monsters and of the NPCs of a DM: loaded one by one, and the ones of monsters are kept for the session.
import {useEffect, useState} from "react";
import {get} from "./api.js";
import {npcStat} from "@shared/npc/npc.js";

const statCache = new Map();

/** Whether the server says that the data has no such monster. A proxy can answer 404 too, but without this code. */
const isMissing = e => e.status === 404 && e.code === "not_found";

function loadStat (k) {
	if (!statCache.has(k)) {
		statCache.set(k, get(`/api/data/monster?k=${encodeURIComponent(k)}`).then(r => r.monster).catch(e => {
			statCache.delete(k);
			throw e;
		}));
	}
	return statCache.get(k);
}

/** The stat block of an NPC of the DM. It comes fresh each time, because the DM can change the NPC during a fight. */
async function loadNpc (id) {
	const {data} = (await get(`/api/npcs/${encodeURIComponent(id)}`)).npc;
	return {...npcStat(data), playersName: data.playersName};
}

const LOADING = {k: null, stat: null, error: null};

/**
 * The stat block of the monster with this key: {stat, error, retry}. `error` is "missing" when the data has no such
 * monster, and "failed" when the stat block did not load, for example without a connection. `retry` then loads it again.
 */
export const useMonsterStat = k => useStat(k, loadStat);

/** The same for an NPC with `npcId`, or for a monster with `k`. */
export const useMonsterOrNpc = ({k, npcId}) => useStat(npcId || k, npcId ? loadNpc : loadStat);

/** The same for one of the two loaders. `k` is the key of a monster or the id of an NPC. */
function useStat (k, load) {
	const [res, setRes] = useState(LOADING);
	const [attempt, setAttempt] = useState(0);
	useEffect(() => {
		if (!k) return undefined;
		let live = true;
		setRes(LOADING);
		load(k).then(stat => live && setRes({k, stat, error: null})).catch(e => live && setRes({k, stat: null, error: isMissing(e) ? "missing" : "failed"}));
		return () => {
			live = false;
		};
	}, [k, load, attempt]);
	const {stat, error} = res.k === k ? res : LOADING;
	return {stat, error, retry: () => setAttempt(n => n + 1)};
}
