// How long the things that are on a character last by their rules: the spells, the states of features and the own effects.
import {MAX_ROUNDS, spellDuration} from "./durations.js";
import {readTimerKey} from "./timers.js";

/** What the player can choose for an own effect beside the rests: value -> duration. */
export const EFFECT_TIMES = new Map([["end", "end"], ["next-start", "next-start"], ["next-end", "next-end"], ["minute", MAX_ROUNDS]]);

/** Gives `keepTimers` the duration of a thing: (key, play state) -> duration or null. A condition has none of its own. */
export function durationsFor ({effects = [], states = [], spells}) {
	const read = {
		state: id => states.find(one => one.id === id)?.lasts ?? null,
		// An own effect ends with the concentration.
		spell: (id, s) => (s.spellEffects[id].own ? null : spellDuration(spells.get(id))),
		effect: id => EFFECT_TIMES.get(effects.find(one => one.id === id)?.until) ?? null,
		condition: () => null,
		concentration: (_id, s) => spellDuration(spells.get(s.concentration)),
	};
	return (key, s) => {
		const {kind, id} = readTimerKey(key);
		return read[kind](id, s);
	};
}
