// What the parts of the initiative tracker share.
import {memberInitiative} from "../../lib/character.js";
import {rollDice, d20Expr} from "@shared/dice.js";
import {LIMITS} from "@shared/character.js";
import {fightReport} from "@shared/initiative.js";

export const rollInit = bonus => rollDice(d20Expr(bonus || 0)).total;
/** The bonus for the roll of a combatant. A character of the party has its newest one, which can have dice. */
export const bonusOf = (party, c, member) => (member ? memberInitiative(party, member) : c.initBonus);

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
