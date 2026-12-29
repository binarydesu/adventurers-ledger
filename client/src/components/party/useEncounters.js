// The encounters of a party as the server has them, with what the planner needs to show and to change them.
import {useEffect, useMemo} from "react";
import {post, put, del} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {useSavedList} from "../../lib/saved-list.js";
import {useGameTables} from "../../lib/game-tables.js";
import {useMonsterList} from "../sheet/Companions.jsx";
import {withCount, withOneMore} from "./encounter-monsters.js";
import {ENCOUNTER_LIMITS, monsterId, moveRow, splitRow} from "@shared/encounter-plan.js";

/**
 * `list` has the encounters, `npcs` the NPCs of the DM, and `entries` the monsters of the data. `save`, `create`, `remove`
 * and the functions for the rows store a change. `reloadAll` loads again what did not come.
 */
export function useEncounters (partyId, npcsAt) {
	const t = useT();
	const {toast} = useApp();
	const base = `/api/parties/${partyId}/encounters`;
	const {list, failed, latest, queue, reload} = useSavedList(base, "encounters");
	const {list: npcs, failed: npcsFailed, reload: reloadNpcs} = useSavedList("/api/npcs", "npcs");
	const {tables, failed: tablesFailed, retry: retryTables} = useGameTables();
	const {entries, error, retry} = useMonsterList();
	const byKey = useMemo(() => new Map((entries || []).map(m => [m.k, m])), [entries]);
	const npcById = useMemo(() => npcs && new Map(npcs.map(x => [x.id, x])), [npcs]);
	// The list of the NPCs is on the same page. An encounter also changes when the DM deletes one of its NPCs.
	useEffect(() => {
		if (!npcsAt) return;
		reloadNpcs();
		reload();
	}, [npcsAt, reload, reloadNpcs]);

	// Without a connection, the list, the monsters and the tables fail together. One button loads them all again.
	const reloadAll = () => {
		reload();
		if (tablesFailed) retryTables();
		if (npcsFailed) reloadNpcs();
		if (error) retry();
	};
	const tooMany = () => toast(t("enc.full", {n: ENCOUNTER_LIMITS.monsters}), "error");
	/** Store a changed encounter. `change` gets the latest one and returns the fields that differ. */
	const save = (id, change) => queue(now => {
		const old = now.find(x => x.id === id);
		return old ? put(`${base}/${id}`, {...old, ...change(old)}) : null;
	});
	/** Makes an encounter with this name. Returns it, or nothing when the server did not make it. */
	const create = async name => {
		const known = new Set(latest.current.map(x => x.id));
		const res = await queue(() => post(base, {name}));
		return res?.encounters.find(x => !known.has(x.id));
	};
	const remove = id => queue(() => del(`${base}/${id}`));
	const addMonster = (id, m) => {
		const now = latest.current.find(x => x.id === id);
		if (now && !now.monsters.some(x => monsterId(x) === m.k) && now.monsters.length >= ENCOUNTER_LIMITS.monsters) return tooMany();
		save(id, x => ({monsters: withOneMore(x.monsters, m)}));
	};
	const changeCount = (id, row, by) => save(id, x => ({monsters: withCount(x.monsters, row, by)}));
	const split = (encounter, row) => {
		if (encounter.monsters.length >= ENCOUNTER_LIMITS.monsters) return tooMany();
		save(encounter.id, x => ({monsters: splitRow(x.monsters, row)}));
	};
	/** Give a row another round. False when the row of this round has no room for its monsters. */
	const setArrival = (encounter, row, arrives) => {
		if (!moveRow(encounter.monsters, row, arrives)) {
			toast(t("enc.roundFull", {n: ENCOUNTER_LIMITS.count}), "error");
			return false;
		}
		save(encounter.id, x => ({monsters: moveRow(x.monsters, row, arrives) || x.monsters}));
		return true;
	};
	return {
		list, failed, reloadAll, npcs, npcsFailed, reloadNpcs, tables, tablesFailed, retryTables, entries, error, retry, byKey, npcById,
		save, create, remove, addMonster, changeCount, split, setArrival,
	};
}
