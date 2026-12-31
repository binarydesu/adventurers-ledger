// What is on a character only for some turns ends by itself: `state.timers` has {key: {at, left}} for it. `at` is the edge of
// the own turn ("start" or "end") at which one turn is gone, and `left` how many are left. The key is the kind and the id of
// the thing: "state:state-rage", "spell:bless|phb", "effect:<id>", "condition:poisoned|phb" or "concentration".
// `state.turns` is {started, ended}, the last own turns of the fight that counted, so that two open sheets of one character
// count each turn once. `state.ended` has what ended by itself: [{key, value}]. The player can bring it back until the next
// own turn. The functions here change the play state that they get.
import {setConcentration} from "./concentration.js";
import {setMode} from "./modes.js";
import {endSpellEffect} from "./spell-effects.js";

export const MAX_TIMERS = 60;
/** A sheet that was closed for longer than this has nothing left that counts turns. */
const MAX_TURNS = 40;
const CONCENTRATION = "concentration";

/** For each kind: the ids that are on, what one of them needs to come back, how it ends and how it comes back. */
const KINDS = {
	state: {
		ids: s => Object.keys(s.modes || {}).filter(id => id.startsWith("state-")),
		value: (s, id) => s.modes[id],
		end: (s, id) => setMode(s, id, null),
		again: setMode,
	},
	spell: {
		ids: s => Object.keys(s.spellEffects || {}),
		value: (s, id) => s.spellEffects[id],
		end: endSpellEffect,
		again: (s, id, value) => {
			s.spellEffects = {...s.spellEffects, [id]: value};
		},
	},
	effect: {
		ids: s => s.activeEffects || [],
		value: () => true,
		end: (s, id) => {
			s.activeEffects = s.activeEffects.filter(one => one !== id);
		},
		again: (s, id) => {
			s.activeEffects = [...(s.activeEffects || []).filter(one => one !== id), id];
		},
	},
	condition: {
		ids: s => s.conditions || [],
		value: () => true,
		end: (s, id) => {
			s.conditions = s.conditions.filter(one => one !== id);
		},
		again: (s, id) => {
			s.conditions = [...(s.conditions || []).filter(one => one !== id), id];
		},
	},
	[CONCENTRATION]: {
		ids: s => (s.concentration ? [""] : []),
		value: s => ({spell: s.concentration, own: Object.fromEntries(Object.entries(s.spellEffects || {}).filter(([, {own}]) => own))}),
		end: s => setConcentration(s, null),
		again: (s, id, {spell, own}) => {
			setConcentration(s, spell);
			if (Object.keys(own || {}).length) s.spellEffects = {...s.spellEffects, ...own};
		},
	},
};

const keyOf = (kind, id) => (kind === CONCENTRATION ? CONCENTRATION : `${kind}:${id}`);
/** The parts of a key: {kind, id}, or null for a text that is none. */
export function readTimerKey (key) {
	const cut = String(key).indexOf(":");
	const [kind, id] = cut < 0 ? [String(key), ""] : [key.slice(0, cut), key.slice(cut + 1)];
	return Object.hasOwn(KINDS, kind) && (kind === CONCENTRATION) === (cut < 0) ? {kind, id} : null;
}

/** The keys of all that is on the character. */
export const timerKeys = s => Object.entries(KINDS).flatMap(([kind, {ids}]) => ids(s).map(id => keyOf(kind, id)));

/** Whether the character is on turn. Without a fight, the player acts, so it is. */
const isOnTurn = s => !s.turns || s.turns.started > s.turns.ended;

const TIMERS = {
	"end": () => ({at: "end", left: 1}),
	"next-start": () => ({at: "start", left: 1}),
	"next-end": onTurn => ({at: "end", left: onTurn ? 2 : 1}),
};
export const DURATIONS = Object.keys(TIMERS);

function putFields (s, field, map) {
	if (Object.keys(map).length) s[field] = map;
	else delete s[field];
}

/** Set how long something lasts from now on: a duration of durations.js, or null for no end. */
export function setTimer (s, key, duration) {
	const {[key]: _old, ...others} = s.timers || {};
	const timer = Object.hasOwn(TIMERS, String(duration)) ? TIMERS[duration](isOnTurn(s)) : {at: "start", left: duration};
	putFields(s, "timers", duration ? {...others, [key]: timer} : others);
}

/** How long a thing still lasts, as {duration, rounds}: the same names as in durations.js, seen from now. null without a timer. */
export function timeLeft (s, key) {
	const timer = s.timers?.[key];
	if (!timer) return null;
	if (timer.at === "start") return timer.left === 1 ? {duration: "next-start"} : {duration: "rounds", rounds: timer.left};
	const turns = timer.left - (isOnTurn(s) ? 1 : 0);
	return turns > 1 ? {duration: "rounds", rounds: turns} : {duration: turns ? "next-end" : "end"};
}

/**
 * Keeps the timers beside a change of the play state from `before` to `s`: what is gone loses its timer, and what is new or started again
 * gets the one of `durationOf(key)`, a duration or null.
 */
export function keepTimers (before, s, durationOf) {
	const on = timerKeys(s);
	const wasOn = new Set(timerKeys(before));
	const again = Object.entries(s.timers || {}).filter(([, timer]) => !timer).map(([key]) => key);
	if (before.concentration !== s.concentration) again.push(CONCENTRATION);
	putFields(s, "timers", Object.fromEntries(Object.entries(s.timers || {}).filter(([key, timer]) => timer && on.includes(key))));
	const isNew = key => !wasOn.has(key) || again.includes(key);
	for (const key of on) if (!s.timers?.[key] && isNew(key) && !isBroughtBack(before, s, key)) setTimer(s, key, durationOf(key, s));
	putEnded(s, (s.ended || []).filter(({key}) => !on.includes(key)));
}

function putEnded (s, list) {
	if (list.length) s.ended = list;
	else delete s.ended;
}

/** `bringBack` takes the note away. A thing that the player starts again still has it. */
const isBroughtBack = (before, s, key) => [before, s].map(state => (state.ended || []).some(one => one.key === key)).join() === "true,false";

function endThing (s, key) {
	const {kind, id} = readTimerKey(key);
	const value = KINDS[kind].value(s, id);
	KINDS[kind].end(s, id);
	s.ended = [...(s.ended || []).filter(one => one.key !== key), {key, value}];
}

/** One edge of an own turn. A new turn also ends the time to bring back what ended before. */
function passEdge (s, at) {
	if (at === "start") delete s.ended;
	const on = timerKeys(s);
	const left = Object.entries(s.timers || {}).filter(([key]) => on.includes(key))
		.map(([key, timer]) => [key, timer.at === at ? {...timer, left: timer.left - 1} : timer]);
	putFields(s, "timers", Object.fromEntries(left.filter(([, timer]) => timer.left > 0)));
	// The concentration takes its own effects with it, so a key can be gone here.
	for (const [key, timer] of left) if (timer.left <= 0 && timerKeys(s).includes(key)) endThing(s, key);
}

/** The next turn begins, without a fight of the party that counts: the old turn ends and the new one starts. */
export function nextTurn (s) {
	passEdge(s, "end");
	passEdge(s, "start");
}

/**
 * Follow the own turns of the fight: {started, ended} from `ownTurns` (used-actions.js), or null without one. A turn that the DM
 * takes back counts nothing again. Returns whether the play state changed.
 */
export function followTurns (s, turns) {
	const known = s.turns;
	const isUsed = turns && (s.timers || s.ended);
	if (!isUsed) {
		delete s.turns;
		return Boolean(known);
	}
	const isNewFight = !known || turns.started < known.started - 1;
	if (!isNewFight && turns.started <= known.started && turns.ended <= known.ended) return false;
	s.turns = {...turns};
	if (isNewFight) return true;
	let {started, ended} = known;
	for (let i = 0; i < MAX_TURNS && (started < turns.started || ended < turns.ended); ++i) {
		if (started > ended) {
			++ended;
			passEdge(s, "end");
		} else {
			++started;
			passEdge(s, "start");
		}
	}
	return true;
}

/** Bring back what ended by itself. It has no timer any more, so the player ends it. */
export function bringBack (s, key) {
	const found = (s.ended || []).find(one => one.key === key);
	const {kind, id} = readTimerKey(key) || {};
	if (found && kind) KINDS[kind].again(s, id, found.value);
	forgetEnded(s, key);
}

/** Close the note about something that ended. */
export function forgetEnded (s, key) {
	putEnded(s, (s.ended || []).filter(one => one.key !== key));
}

/** A rest is longer than all that counts turns, so nothing of it is left. */
export function endAtRest (s) {
	for (const key of Object.keys(s.timers || {})) if (timerKeys(s).includes(key)) endThing(s, key);
	for (const field of ["timers", "turns", "ended"]) delete s[field];
}
