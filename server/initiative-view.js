// The initiative of a party as the DM or a player gets it. What the DM hides stays here. A sidekick in the list has no
// hit points of its own: the list stores only its NPC and its place, and each answer takes the values of now from the card.
import {isRunning} from "../shared/initiative.js";
import {shownTo} from "../shared/npc/npc-names.js";
import {shownSidekick, sidekickFields} from "../shared/npc/sidekick-share.js";

/** `sidekicks` comes from `sidekicksIn`. */
export function initiativeViews (sidekicks) {
	/** The list with the values of now for its sidekicks. One that does not travel any more is a monster like the others. */
	const current = party => {
		const init = party.initiative;
		if (!init.combatants.some(c => c.sidekick)) return init;
		return {...init, combatants: init.combatants.map(c => {
			if (!c.sidekick) return c;
			const doc = sidekicks.find(party, c.npcId);
			const {sidekick, playersName, tempHp, ...rest} = c;
			if (doc) return {...rest, sidekick, ...sidekickFields(doc, sidekicks.entryOf(party, c.npcId))};
			// Without its card, it is a monster. The players do not know its name yet, so they do not get its picture either.
			return {...rest, ...(tempHp ? {tempHp} : {}), ...(playersName ? {playersName} : {}), ...(playersName && !rest.revealed ? {token: null} : {})};
		})};
	};
	/** The name and the picture of a figure that the players see. */
	const shownOf = (party, c) => (c.sidekick && !c.revealed ? shownSidekick(sidekicks.find(party, c.npcId)) : shownTo(c));
	/** The marks for the players. The name of an attacker is the one that they see, and a hidden attacker has none. */
	const shownMarks = (party, {combatants}, marks) => marks.map(({by: _, byId, ...mark}) => {
		const attacker = combatants.find(c => c.id === byId && !c.hidden);
		return attacker ? {...mark, by: shownOf(party, attacker).name} : mark;
	});
	const forPlayer = (party, userId) => {
		const init = current(party);
		const turn = init.combatants[init.turn];
		return {
			round: init.round,
			started: isRunning(init),
			currentId: isRunning(init) && turn && !turn.hidden ? turn.id : null,
			combatants: init.combatants.filter(c => !c.hidden).map(c => {
				const marks = c.masteryMarks ? {masteryMarks: shownMarks(party, init, c.masteryMarks)} : {};
				if (c.kind === "pc") return {...c, ...marks};
				// The DM can leave the hit points out and count them on paper. Then there is no status.
				const status = c.hpMax == null ? null : c.hp <= 0 ? "down" : c.hpMax && c.hp / c.hpMax <= 0.5 ? "bloodied" : "healthy";
				const shown = shownOf(party, c);
				return {
					id: c.id, kind: c.kind, name: shown.name, token: shown.token, init: c.init, conditions: c.conditions, status, ...marks,
					// Without access, nothing says that this is a sidekick.
					...(c.sidekick && sidekicks.mayUse(party, c.npcId, userId)
						? {sidekickId: c.npcId, hp: c.hp, hpMax: c.hpMax, ...(c.tempHp ? {tempHp: c.tempHp} : {})}
						: {}),
				};
			}),
		};
	};
	return {current, view: (party, userId) => (userId === party.dmId ? current(party) : forPlayer(party, userId))};
}
