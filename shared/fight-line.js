// What the sheet of a character says about the running fight of its party. It reads the list that the user also sees on the
// page "Initiative", so it knows nothing about hidden figures.
import {currentIdOf, isRunning} from "./initiative.js";

/**
 * {round, current, next, isOwn, isOwnNext, needsValue}, or null without a running fight. `current` and `next` are names.
 * Both are null while a hidden figure has its turn. `needsValue`: the character has no initiative in this fight yet.
 */
export function fightLine (init, characterId) {
	if (!init || !isRunning(init)) return null;
	const list = init.combatants;
	const isOwn = c => Boolean(c?.characterId) && c.characterId === characterId;
	const at = list.findIndex(c => c.id === currentIdOf(init));
	const current = at < 0 ? null : list[at];
	const next = current && list.length > 1 ? list[(at + 1) % list.length] : null;
	return {
		round: init.round,
		current: current?.name ?? null,
		next: next?.name ?? null,
		isOwn: isOwn(current),
		isOwnNext: isOwn(next),
		needsValue: (list.find(isOwn)?.init ?? null) === null,
	};
}
