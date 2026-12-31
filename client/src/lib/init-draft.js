// The changes of the initiative that are not on the server yet, for a DM who leaves the page without a connection. They
// are in the session storage: they stay over a reload, end with the tab, and belong to one user and one party. Another
// script of this origin can write there too, so everything that comes back is built again field by field.
import {LIMITS} from "../../../shared/character.js";
import {MAX_COMBATANTS, MAX_REMOVED, MAX_USED_NAMES} from "../../../shared/initiative.js";
import {readMarks} from "../../../shared/mastery-marks.js";
import {IMAGE_PATH_RE} from "../../../shared/util.js";

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const keyOf = partyId => `ledger.initDraft:${partyId}`;

/** Thrown for a value that this app does not write. Then the whole draft does not count. */
function need (ok) {
	if (!ok) throw new Error("not a draft of this app");
}
const list = (value, max) => {
	need(Array.isArray(value) && value.length <= max);
	return value;
};

// Each check gets a value that is not null or undefined.
const text = max => v => typeof v === "string" && v.length <= max;
const whole = (min, max) => v => Number.isSafeInteger(v) && v >= min && v <= max;
const number = v => Number.isFinite(v);
const flag = v => typeof v === "boolean";
const id = v => typeof v === "string" && ID_RE.test(v);

const FIGURE = {
	id, kind: v => v === "pc" || v === "npc", name: text(80), init: whole(-20, 60), initBonus: number, hidden: flag, note: text(200), group: id,
	characterId: id,
	conditions: v => Array.isArray(v) && v.length <= LIMITS.conditions && v.every(text(LIMITS.key)),
	masteryMarks: v => JSON.stringify(v) === JSON.stringify(readMarks(v)),
	hp: number, tempHp: number, hpMax: number, ac: number, monsterKey: text(200), npcId: id, sidekick: flag, playersName: text(80), revealed: flag,
	token: text(2000), arrives: whole(1, 999), told: flag,
};
const REMOVED = {id, name: text(80), hidden: flag, defeated: flag};

/** The known fields of an entry. An empty one stays as it is, so that both lists of a draft say the same. */
function fields (entry, checks) {
	need(entry !== null && typeof entry === "object" && id(entry.id) && text(80)(entry.name));
	const out = {};
	for (const [key, check] of Object.entries(checks)) {
		if (!Object.hasOwn(entry, key)) continue;
		need(entry[key] == null || check(entry[key]));
		out[key] = entry[key];
	}
	// Homebrew can have any address for its picture. As on the server, the app shows no picture then.
	if (out.token && !IMAGE_PATH_RE.test(out.token)) out.token = null;
	return out;
}

function readList (init) {
	need(init !== null && typeof init === "object" && whole(1, 999)(init.round) && whole(0, MAX_COMBATANTS)(init.turn));
	need((init.started === undefined || flag(init.started)) && (init.version === undefined || whole(0, Number.MAX_SAFE_INTEGER)(init.version)));
	const {round, turn, started, version} = init;
	const figures = value => list(value, MAX_COMBATANTS).map(c => fields(c, FIGURE));
	const out = {round, turn, ...(started === undefined ? {} : {started}), ...(version === undefined ? {} : {version}), combatants: figures(init.combatants)};
	need(out.combatants.every(c => c.kind));
	if (init.waiting !== undefined) out.waiting = figures(init.waiting);
	if (init.removed !== undefined) out.removed = list(init.removed, MAX_REMOVED).map(c => fields(c, REMOVED));
	if (init.usedNames !== undefined) out.usedNames = list(init.usedNames, MAX_USED_NAMES).map(x => {
		need(text(80)(x));
		return x;
	});
	return out;
}

/** The place of one party for its DM: `read()` gives {base, mine} or null, and `keep` is the one of `InitSync`. */
export function initDraft (userId, partyId, storage = globalThis.sessionStorage) {
	const key = keyOf(partyId);
	let written = null;
	return {
		read () {
			try {
				const saved = storage.getItem(key);
				const {user, base, mine} = JSON.parse(saved);
				if (user !== userId) return null;
				const draft = {base: readList(base), mine: readList(mine)};
				written = saved;
				return draft;
			} catch {
				return null;
			}
		},
		/** A save that ends after its page closed must not touch what a newer visit of the page keeps. */
		keep (draft, closed = false) {
			try {
				if (closed && storage.getItem(key) !== written) return;
				written = draft && JSON.stringify({user: userId, ...draft});
				if (draft) storage.setItem(key, written);
				else storage.removeItem(key);
			} catch { /* no storage or no room: then the change ends with the page */ }
		},
	};
}
