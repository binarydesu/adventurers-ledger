// What the parts of the initiative tracker share.
import {storage} from "../../lib/api.js";
import {memberInitiative} from "../../lib/character.js";
import {rollDice, d20Expr} from "@shared/dice.js";
import {LIMITS} from "@shared/character.js";
import {newItemId} from "@shared/engine/item-id.js";
import {fightReport, newPlayer, newSidekick} from "@shared/initiative.js";

export const rollInit = bonus => rollDice(d20Expr(bonus || 0)).total;
/** The bonus for the roll of a combatant. A character of the party has its newest one, which can have dice. */
export const bonusOf = (party, c, member) => (member ? memberInitiative(party, member) : c.initBonus);

/** The members and the sidekicks of a party that the list does not have yet, as {members, sidekicks}. */
export function missingFrom (init, members, sidekicks) {
	const characters = new Set(init.combatants.map(c => c.characterId).filter(Boolean));
	const npcs = new Set(init.combatants.filter(c => c.sidekick).map(c => c.npcId));
	return {members: members.filter(m => !characters.has(m.characterId)), sidekicks: sidekicks.filter(x => !npcs.has(x.id))};
}

/** New combatants for the members and the sidekicks that `missingFrom` gives. */
export const partyCombatants = ({members, sidekicks}) => [
	...members.map(m => newPlayer({name: m.name, characterId: m.characterId, initBonus: m.summary?.initiative || 0}, newItemId)),
	...sidekicks.map(x => newSidekick(x, newItemId)),
];

/** What the DM chose for new monsters: one value for a group, and whether the app rolls. */
export const monsterOptions = {
	group: () => storage.get("ledger.initGroup", true),
	auto: () => storage.get("ledger.initAuto", false),
	setGroup: on => storage.set("ledger.initGroup", on),
	setAuto: on => storage.set("ledger.initAuto", on),
};

/** Whether a combatant or a wave has a stat block: of a monster, or of an NPC of the DM. */
export const hasStat = c => Boolean(c.monsterKey || c.npcId);

/** Monsters of one kind in a text: "3× Goblin", or the name of a single one. */
export const waveName = w => (w.ids.length > 1 ? `${w.ids.length}× ${w.name}` : w.name);

/** The report of a fight as the text of a note. The DM changes it before the players see it. */
export function reportText (init, t) {
	const {rounds, characters, monsters} = fightReport(init);
	const states = {defeated: t("init.report.defeated"), removed: t("init.report.removed"), alive: t("init.report.alive")};
	const line = c => {
		const state = c.state ? `: ${states[c.state]}` : "";
		return `- ${c.name}${state}${c.hidden ? ` (${t("init.report.hidden")})` : ""}`;
	};
	const part = (title, list) => (list.length ? [[title, ...list.map(line)].join("\n")] : []);
	const parts = [t("init.report.rounds", {n: rounds}), ...part(t("init.report.characters"), characters), ...part(t("init.report.monsters"), monsters)];
	return parts.join("\n\n").slice(0, LIMITS.noteText);
}
