// What a character used in this turn: the action, the bonus action and the reaction. The state is only in the browser
// tab of the player: {used, turn}. `turn` is the round of the last own turn that the state knows, or 0 without a fight.
import {currentIdOf, isRunning} from "./initiative.js";

export const TURN_ACTIONS = ["action", "bonus", "reaction"];
export const NOTHING_USED = Object.freeze({used: Object.freeze([]), turn: 0});

/** The state from the storage of the browser, or the empty one. */
export function readUsed (value) {
	const used = TURN_ACTIONS.filter(type => Array.isArray(value?.used) && value.used.includes(type));
	const turn = Number.isSafeInteger(value?.turn) && value.turn > 0 ? value.turn : 0;
	return used.length || turn ? {used, turn} : NOTHING_USED;
}

export const toggleUsed = (state, type) => ({...state, used: state.used.includes(type) ? state.used.filter(x => x !== type) : [...state.used, type]});

/**
 * The own turns of a character in a running fight: {started, ended}, the rounds of the last turn that began and of the last
 * one that is over. The character is on turn while `started` is the higher one. Null without a fight, or when the character
 * is not in it. `known` is the round of the last turn that the caller knows.
 */
export function ownTurns (init, characterId, known = 0) {
	const list = init?.combatants || [];
	const own = list.findIndex(c => c.characterId && c.characterId === characterId);
	if (own < 0 || !isRunning(init)) return null;
	const started = lastTurn(init, own, known);
	return {started, ended: currentIdOf(init) === list[own].id ? started - 1 : started};
}

/**
 * The state after an answer or a live event of the initiative, for the DM or for a player. It is empty when a turn of
 * the character began since the last one, also when the sheet was closed in the meantime. Without a change, the same
 * object comes back.
 */
export function followFight (state, init, characterId) {
	const turns = ownTurns(init, characterId, state.turn);
	const turn = turns ? turns.started : 0;
	if (turn === state.turn) return state;
	return {used: turns ? [] : state.used, turn};
}

/** The round of the last turn that the combatant at `own` had or has. */
function lastTurn (init, own, known) {
	const currentId = currentIdOf(init);
	const at = init.combatants.findIndex(c => c.id === currentId);
	// A hidden figure has its turn. A player does not see if it stands before or after the character.
	if (at < 0) return known === init.round ? known : init.round - 1;
	return at >= own ? init.round : init.round - 1;
}
