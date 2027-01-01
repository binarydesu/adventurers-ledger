// The monsters of an encounter as the planner shows and changes them. A row is one kind of monster that arrives in one
// round, and several rows can have the same kind. The rules for rows are in shared/encounter-plan.js.
import {ENCOUNTER_LIMITS, monsterId, rowId} from "../../../../shared/encounter-plan.js";

/**
 * A monster of an encounter with what the lists know about it now: `entry` from the data, or `npc` from the NPCs of the DM. An
 * NPC has its name and its rating of now. A deleted one has `deleted` and keeps the last ones.
 */
export function withFacts (m, byKey, npcs) {
	if (!m.npcId) {
		const entry = byKey.get(m.key);
		return {...m, entry, legendary: entry?.legendary, xp: entry?.xp};
	}
	const npc = npcs?.get(m.npcId);
	return npc ? {...m, npc, name: npc.name, cr: npc.cr, legendary: npc.legendary} : {...m, deleted: Boolean(npcs)};
}

/** One entry for each kind of monster, with the number of all its rows. */
export function kindsOf (monsters) {
	const kinds = new Map();
	for (const m of monsters) kinds.set(monsterId(m), {...m, count: m.count + (kinds.get(monsterId(m))?.count || 0)});
	return kinds;
}

/** A row for an entry of the monster browser, or for a suggestion. */
export function asRow (m, count = 1) {
	const who = m.npcId ? {npcId: m.npcId} : {key: m.k};
	return {...who, name: m.name.slice(0, 80), cr: m.cr, count: Math.min(ENCOUNTER_LIMITS.count, count)};
}

/** The rows with one more monster of this kind. */
export function withOneMore (rows, m) {
	const old = rows.find(y => monsterId(y) === m.k);
	if (!old) return [...rows, asRow(m)];
	return rows.map(y => (y === old ? {...y, count: Math.min(ENCOUNTER_LIMITS.count, y.count + 1)} : y));
}

/** The rows with the number of one row changed by `by`. At least one monster stays. */
export function withCount (rows, row, by) {
	return rows.map(m => (rowId(m) === row ? {...m, count: Math.max(1, Math.min(ENCOUNTER_LIMITS.count, m.count + by))} : m));
}
