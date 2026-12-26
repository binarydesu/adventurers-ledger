// Prepared encounters of the game master: the monsters, who of the group takes part, and a note. Pure functions. The
// server checks every request and every backup with them, and keeps the encounters away from the players.
import {TreasuryError, parseName} from "./treasury.js";

export const ENCOUNTER_LIMITS = Object.freeze({encounters: 40, monsters: 15, count: 30, arrives: 99, guests: 10, note: 2000});

const CR_RE = /^(\d{1,3}|1\/[248])$/;
const KEY_BAD_RE = /[\u0000-\u001f\u007f<>]/;
const NOTE_BAD_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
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

/** A monster of an encounter. The name and the rating stay readable when the data loses the monster. */
function parseMonster (m) {
	if (!isObj(m)) throw new TreasuryError("a monster must be an object");
	if (typeof m.key !== "string" || !m.key || m.key.length > 200 || KEY_BAD_RE.test(m.key)) throw new TreasuryError("invalid monster key");
	if (m.cr != null && (typeof m.cr !== "string" || !CR_RE.test(m.cr))) throw new TreasuryError("invalid challenge rating");
	return {
		key: m.key.toLowerCase(), name: parseName(m.name), cr: m.cr ?? null, count: whole(m.count, 1, ENCOUNTER_LIMITS.count, "the number of monsters"),
		// Without a round, the monsters are there from the start.
		...(m.arrives == null ? {} : {arrives: whole(m.arrives, 2, ENCOUNTER_LIMITS.arrives, "the round of the arrival")}),
	};
}

/** A whole encounter from a request or a backup. `isId` checks the ids of characters and of the loot drop. */
export function parseEncounter (input, {id, version, isId}) {
	if (!isObj(input)) throw new TreasuryError("an encounter must be an object");
	const monsters = list(input.monsters, ENCOUNTER_LIMITS.monsters, "monsters").map(parseMonster);
	if (new Set(monsters.map(m => m.key)).size !== monsters.length) throw new TreasuryError("a monster stands in an encounter once, with its number");
	const note = input.note ?? "";
	if (typeof note !== "string" || note.length > ENCOUNTER_LIMITS.note || NOTE_BAD_RE.test(note)) throw new TreasuryError(`a note must have at most ${ENCOUNTER_LIMITS.note} characters`);
	const absent = [...new Set(list(input.absent, 60, "absent characters"))];
	if (!absent.every(isId) || (input.lootId != null && !isId(input.lootId))) throw new TreasuryError("invalid id");
	return {
		id, version, name: parseName(input.name), monsters, note, absent,
		// Characters that the party in the app does not have, for example of a player with a sheet on paper.
		guests: list(input.guests, ENCOUNTER_LIMITS.guests, "guests").map(level => whole(level, 1, 20, "a level")),
		lootId: input.lootId ?? null,
	};
}

/** The members that take part, and the levels of all characters in the fight. */
export function fighters (encounter, members) {
	const present = members.filter(m => !encounter.absent.includes(m.characterId));
	return {present, levels: [...present.map(m => Math.max(1, Math.min(20, m.summary?.level || 1))), ...encounter.guests]};
}
