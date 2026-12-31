// The turns of the character count down what is on it for some turns (@shared/engine/timers.js). In a fight of the party, the
// initiative gives the turns. Without one, the player does with "New turn".
import {useEffect} from "react";
import {followTurns, nextTurn} from "@shared/engine/timers.js";
import {ownTurns} from "@shared/used-actions.js";
import {useUsedActions} from "./used-actions.js";

/**
 * What the player used in this turn (`useUsedActions`), and `count`: the function that counts one turn by hand, or null while
 * the fight counts. `clear` is "New turn": it does both. `init` comes from `usePartyFight`, and `inParty` says that it can
 * come. `state` is the play state, and `setState` is null for somebody who does not count the turns.
 */
export function useOwnTurns ({id, init, inParty, state, setState}) {
	const used = useUsedActions(id, init);
	const isKnown = Boolean(init) || !inParty;
	const turns = init ? ownTurns(init, id, state?.turns?.started) : null;
	const follows = Boolean(setState && isKnown && state) && followTurns(structuredClone(state), turns);
	useEffect(() => {
		if (follows) setState(s => followTurns(s, init ? ownTurns(init, id, s.turns?.started) : null));
	});
	const count = () => {
		if (setState && (state?.timers || state?.ended)) setState(nextTurn);
	};
	return {
		...used,
		count: turns ? null : count,
		clear: () => {
			used.clear();
			if (!turns) count();
		},
	};
}
