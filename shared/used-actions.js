// What a character used in this turn: the action, the bonus action and the reaction. The state is only in the browser
// tab of the player: {used, turn}. `turn` is the round of the last own turn that the state knows, or 0 without a fight.
import {isRunning} from "./initiative.js";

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
 * The state after an answer or a live event of the initiative, for the DM or for a player. It is empty when a turn of
 * the character began since the last one, also when the sheet was closed in the meantime. Without a change, the same
 * object comes back.
 */
export function followFight (state, init, characterId) {
	const list = init?.combatants || [];
	const own = list.findIndex(c => c.characterId && c.characterId === characterId);
	const running = own >= 0 && isRunning(init);
	const turn = running ? lastTurn(init, own, state.turn) : 0;
	if (turn === state.turn) return state;
	return {used: running ? [] : state.used, turn};
}

/** The round of the last turn that the combatant at `own` had or has. */
function lastTurn (init, own, known) {
	const currentId = Object.hasOwn(init, "currentId") ? init.currentId : init.combatants[init.turn]?.id;
	const at = init.combatants.findIndex(c => c.id === currentId);
	// A hidden figure has its turn. A player does not see if it stands before or after the character.
	if (at < 0) return known === init.round ? known : init.round - 1;
	return at >= own ? init.round : init.round - 1;
}
