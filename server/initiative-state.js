// The list of the initiative as the API and a restored backup accept it. Both read it here, so that a fight from a file
// is the same as a fight from the page of the DM.
import {newId, isId} from "./store.js";
import {bad, isObj, lineReader} from "./backup-party.js";
import {LIMITS} from "../shared/character.js";
import {isRunning, readInit, turnWithout, MAX_COMBATANTS, MAX_REMOVED, MAX_USED_NAMES} from "../shared/initiative.js";
import {MAX_TEMP_HP} from "../shared/hp-change.js";
import {marksField} from "../shared/mastery-marks.js";
import {IMAGE_PATH_RE} from "../shared/util.js";

const clamp = (value, min, max) => Math.max(min, Math.min(max, Math.trunc(Number(value) || 0)));
const numberOrNull = (value, min, max) => (value == null || value === "" ? null : clamp(value, min, max));

/**
 * Builds the list again field by field, without its version. `fail(text)` makes the error for a wrong value.
 * `isMember(characterId)` and `isSidekick(npcId)` say who belongs to the party.
 */
export function readInitiative (value, {fail, isMember, isSidekick}) {
	if (!isObj(value) || !Array.isArray(value.combatants) || value.combatants.length > MAX_COMBATANTS) throw fail("Invalid initiative state");
	const line = lineReader(fail);
	const list = key => (Array.isArray(value[key]) ? value[key] : []);
	const ids = new Set();
	const once = new Set(); // the characters and the sidekicks that are in the list
	const conditions = keys => [...new Set(keys.slice(0, LIMITS.conditions).map(x => line(x, LIMITS.key, "condition", {required: true})))];
	const read = (c, later = false) => {
		if (!isObj(c)) return null;
		const kind = c.kind === "pc" ? "pc" : "npc";
		const item = {
			id: isId(c.id) && !ids.has(c.id) ? c.id : newId(),
			kind,
			name: line(c.name, 80, "name", {required: true}),
			init: readInit(c.init),
			initBonus: clamp(c.initBonus, -20, 30),
			// A character of the app has its conditions and its marks on the sheet only.
			conditions: Array.isArray(c.conditions) && c.characterId == null ? conditions(c.conditions) : [],
			...(c.characterId == null ? marksField(c.masteryMarks) : {}),
			hidden: c.hidden === true,
			note: line(c.note, 200, "note"),
		};
		// Combatants of one group share one initiative.
		if (isId(c.group)) item.group = c.group;
		if (kind === "pc") {
			// A player without a character in the app has only a name.
			if (c.characterId != null) {
				if (!isId(c.characterId) || once.has(c.characterId) || !isMember(c.characterId)) return null;
				once.add(c.characterId);
				item.characterId = c.characterId;
			}
		} else {
			item.hpMax = numberOrNull(c.hpMax, 0, 99999);
			item.hp = item.hpMax == null ? null : numberOrNull(c.hp ?? c.hpMax, -999, 99999);
			const tempHp = item.hpMax == null ? 0 : clamp(c.tempHp, 0, MAX_TEMP_HP);
			if (tempHp) item.tempHp = tempHp;
			item.ac = numberOrNull(c.ac, 0, 99);
			item.monsterKey = line(c.monsterKey, 200, "monsterKey");
			if (isId(c.npcId)) item.npcId = c.npcId; // only for the DM, as the key
			// A sidekick that travels with the party is in the list once. Its values come from its card (initiative-view.js).
			// It never waits for a later round: only a monster does.
			if (!later && c.sidekick === true && item.npcId && isSidekick(item.npcId)) {
				if (once.has(item.npcId)) return null;
				once.add(item.npcId);
				item.sidekick = true;
			}
			if (c.playersName) item.playersName = line(c.playersName, 80, "playersName");
			if (c.playersName && c.revealed === true) item.revealed = true;
			item.token = typeof c.token === "string" && IMAGE_PATH_RE.test(c.token) ? c.token : null;
		}
		ids.add(item.id);
		return item;
	};
	// The page of the DM can still have a character that left the party. Its turn is an index of that list.
	const places = value.combatants.map(c => read(c));
	const started = isRunning(value);
	const present = new Set(places.filter(Boolean).map(c => c.id));
	const isNew = c => !present.has(c.id);
	// The monsters that arrive in a later round. One that is in the list already has arrived.
	const waiting = list("waiting").slice(0, MAX_COMBATANTS).filter(c => isObj(c) && c.kind !== "pc" && isNew(c));
	// Only a running fight has removed monsters. The newest ones count.
	const removed = (started ? list("removed").slice(-MAX_REMOVED) : []).filter(c => isObj(c) && isId(c.id) && isNew(c));
	return {
		round: clamp(value.round || 1, 1, 999),
		turn: turnWithout(places, value.turn),
		started,
		combatants: places.filter(Boolean),
		waiting: waiting.map(c => ({...read(c, true), arrives: clamp(c.arrives, 1, 999), ...(c.told === true ? {told: true} : {})})),
		removed: removed.map(c => ({
			id: c.id,
			name: line(c.name, 80, "name", {required: true}),
			hidden: Boolean(c.hidden),
			defeated: Boolean(c.defeated),
		})),
		usedNames: [...new Set(list("usedNames").slice(-MAX_USED_NAMES).map(x => line(x, 80, "name", {required: true})))],
	};
}

/** The fight of a party in a backup file, with the same checks as one from the API. The version stays. */
export function readFight (init, what) {
	const fight = readInitiative(init, {
		fail: message => bad(`${what}: ${message}`),
		isMember: () => true, // the restore looks at the members later, when it knows them all
		isSidekick: () => true, // the same
	});
	// A list from an older version has no such field, and it stays as it is.
	for (const key of ["waiting", "removed", "usedNames"]) if (!Array.isArray(init[key])) delete fight[key];
	if (Number.isSafeInteger(init.version) && init.version > 0) fight.version = init.version;
	return fight;
}
