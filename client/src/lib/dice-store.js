// The dice log over a reload. It is in the session storage, so it ends with the tab, and another tab has its own.
import {describeRoll} from "../../../shared/dice.js";

const KEY = "ledger.diceLog";
const MOST = 50;

const isText = value => value == null || typeof value === "string";

/** True for an entry that the dice panel can show. */
function isRoll (e) {
	try {
		return typeof e.id === "string" && [e.label, e.text, e.username, e.characterName, e.partyId, e.result.mode, e.result.expression].every(isText)
			&& Number.isFinite(e.result.total) && typeof describeRoll(e.result) === "string";
	} catch {
		return false;
	}
}

/** The saved rolls of this user, newest first. Damaged entries and those of another user stay out. */
export function readRolls (userId, storage = globalThis.sessionStorage) {
	try {
		const saved = JSON.parse(storage.getItem(KEY));
		return saved.user === userId ? saved.rolls.filter(isRoll).slice(0, MOST) : [];
	} catch {
		return [];
	}
}

export function saveRolls (userId, rolls, storage = globalThis.sessionStorage) {
	try {
		storage.setItem(KEY, JSON.stringify({user: userId, rolls: rolls.slice(0, MOST)}));
	} catch { /* no storage or no room: the log ends with the page */ }
}
