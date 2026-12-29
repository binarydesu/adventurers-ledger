// Prepared encounters of the game master: the monsters, who of the group takes part, and a note. Pure functions. The
// server checks every request and every backup with them, and keeps the encounters away from the players.
import {isText, lineWithoutMarks, textWithoutMarks} from "./text-rules.js";
import {TreasuryError, parseName} from "./treasury.js";

export const ENCOUNTER_LIMITS = Object.freeze({encounters: 40, monsters: 15, count: 30, arrives: 99, guests: 10, note: 2000});

const CR_RE = /^(\d{1,3}|1\/[248])$/;
const KEY_BAD_RE = /[\u0000-\u001f\u007f<>]/;
const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

function whole (v, min, max, what) {
	if (!Number.isInteger(v) || v < min || v > max) throw new TreasuryError(`${what} must be a whole number from ${min} to ${max}`);
	return v;
}

function list (v, max, what) {
	if (v == null) return [];
	if (!Array.isArray(v) || v.length > max) throw new TreasuryError(`${what} must be a list of at most ${max} entries`);
	return v;
}

/** The name of an encounter or of an NPC. One of an older version can have characters that nobody sees. */
const tidyName = v => parseName(typeof v === "string" ? lineWithoutMarks(v) : v);

/** What a monster of an encounter is: its key in the data, or the id of an NPC of the DM. */
export const monsterId = m => m.npcId || m.key;

/** The round in which a row of monsters is there. */
const roundOf = m => m.arrives || 1;

/** One row of the planner. The same monster can have a row for each round. */
export const rowId = m => `${monsterId(m)}|${roundOf(m)}`;

/** The rows after the split of one: half of its monsters arrive in the next round that has no row of this monster yet. */
export function splitRow (monsters, id) {
	const row = monsters.find(m => rowId(m) === id);
	if (!row || row.count < 2 || monsters.length >= ENCOUNTER_LIMITS.monsters) return monsters;
	const free = Array.from({length: ENCOUNTER_LIMITS.arrives - 1}, (_, i) => i + 2).filter(n => !monsters.some(m => rowId(m) === `${monsterId(row)}|${n}`));
	const arrives = free.find(n => n > roundOf(row)) ?? free.at(-1);
	const part = Math.floor(row.count / 2);
	return monsters.flatMap(m => (m === row ? [{...row, count: row.count - part}, {...row, count: part, arrives}] : [m]));
}

/**
 * The rows after one of them gets another round (undefined for the start). Two rows of a monster with the same round
 * become one. Null when this one would have too many monsters.
 */
export function moveRow (monsters, id, arrives) {
	const row = monsters.find(m => rowId(m) === id);
	if (!row) return monsters;
	const {arrives: old, ...rest} = row;
	const moved = {...rest, ...(arrives ? {arrives} : {})};
	const other = monsters.find(m => m !== row && rowId(m) === rowId(moved));
	if (other && other.count + row.count > ENCOUNTER_LIMITS.count) return null;
	return monsters.filter(m => m !== other).map(m => (m === row ? {...moved, count: row.count + (other?.count || 0)} : m));
}

const isMonsterKey = key => typeof key === "string" && key !== "" && key.length <= 200 && !KEY_BAD_RE.test(key);

/**
 * A monster of an encounter, or an NPC with `npcId` in the place of the key. The name and the rating stay readable when the
 * data loses the monster, or when the DM deletes the NPC.
 */
function parseMonster (m, isId) {
	if (!isObj(m)) throw new TreasuryError("a monster must be an object");
	const isNpc = m.npcId != null;
	if (isNpc && !isId(m.npcId)) throw new TreasuryError("invalid id of an NPC");
	if (!isNpc && !isMonsterKey(m.key)) throw new TreasuryError("invalid monster key");
	if (m.cr != null && (typeof m.cr !== "string" || !CR_RE.test(m.cr))) throw new TreasuryError("invalid challenge rating");
	return {
		...(isNpc ? {npcId: m.npcId} : {key: m.key.toLowerCase()}),
		name: tidyName(m.name),
		cr: m.cr ?? null,
		count: whole(m.count, 1, ENCOUNTER_LIMITS.count, "the number of monsters"),
		// Without a round, the monsters are there from the start.
		...(m.arrives == null ? {} : {arrives: whole(m.arrives, 2, ENCOUNTER_LIMITS.arrives, "the round of the arrival")}),
	};
}

/** A whole encounter from a request or a backup. `isId` checks the ids of characters, sidekicks and the loot drop. */
export function parseEncounter (input, {id, version, isId}) {
	if (!isObj(input)) throw new TreasuryError("an encounter must be an object");
	const monsters = list(input.monsters, ENCOUNTER_LIMITS.monsters, "monsters").map(m => parseMonster(m, isId));
	if (new Set(monsters.map(rowId)).size !== monsters.length) {
		throw new TreasuryError("a monster stands in an encounter once for each round, with its number");
	}
	const note = typeof input.note === "string" ? textWithoutMarks(input.note) : input.note ?? "";
	if (typeof note !== "string" || note.length > ENCOUNTER_LIMITS.note || !isText(note)) {
		throw new TreasuryError(`a note must have at most ${ENCOUNTER_LIMITS.note} characters`);
	}
	const absent = [...new Set(list(input.absent, 60, "absent characters"))];
	if (!absent.every(isId) || (input.lootId != null && !isId(input.lootId))) throw new TreasuryError("invalid id");
	return {
		id, version, name: tidyName(input.name), monsters, note, absent,
		// Characters that the party in the app does not have, for example of a player with a sheet on paper.
		guests: list(input.guests, ENCOUNTER_LIMITS.guests, "guests").map(level => whole(level, 1, 20, "a level")),
		lootId: input.lootId ?? null,
	};
}

/**
 * Give the encounters the last name and rating of an NPC that goes away, so that they stay right without it. Returns the
 * changed list, or null when nothing changes.
 */
export function keepNpc (encounters, npcId, {name, cr}) {
	const last = old => {
		try {
			return {name: tidyName(name), cr};
		} catch {
			return {name: old.name, cr}; // the name of an NPC of an older version can be nothing but characters that do not show
		}
	};
	let changed = false;
	const list = encounters.map(x => {
		// The NPC can have more than one row.
		const monsters = x.monsters.map(m => (m.npcId === npcId ? {...m, ...last(m)} : m));
		if (monsters.every((m, i) => m.name === x.monsters[i].name && m.cr === x.monsters[i].cr)) return x;
		changed = true;
		return {...x, version: x.version + 1, monsters};
	});
	return changed ? list : null;
}

/**
 * The members and the sidekicks that take part, and the levels of all characters in the fight. A sidekick counts as a
 * character of its level. `sidekicks` has the cards of the DM (sidekick-share.js).
 */
export function fighters (encounter, members, sidekicks = []) {
	const present = members.filter(m => !encounter.absent.includes(m.characterId));
	const helpers = sidekicks.filter(x => !encounter.absent.includes(x.id));
	const levelOf = member => Math.max(1, Math.min(20, member.summary?.level || 1));
	return {present, helpers, levels: [...present.map(levelOf), ...helpers.map(x => x.sidekick.level), ...encounter.guests]};
}
