// What a party and the list of characters show of a character without its data.
import {MORE_ABILITIES} from "../../../shared/engine/more-abilities.js";
import {spentUses} from "../../../shared/engine/counters.js";

function clamp (n, a, b) {
	return Math.max(a, Math.min(b, Number(n) || 0));
}

/** The summary of a character for the server. It keeps to the limits that `validateSummary` checks. */
export function computeSummary (res, char) {
	const s = res.sheet;
	const more = MORE_ABILITIES.filter(ab => Object.hasOwn(s.scores, ab)).map(ab => [ab, clamp(s.scores[ab], -99, 199)]);
	return {
		...(more.length ? {more: Object.fromEntries(more)} : {}),
		level: s.totalLevel,
		classes: s.classes.map(c => `${c.name} ${c.level}${c.subclass ? ` (${c.subclass.shortName || c.subclass.name})` : ""}`).join(" / ").slice(0, 200),
		species: s.species?.name?.slice(0, 120) || "",
		hpMax: Math.max(0, Math.min(9999, s.hp.max)),
		ac: Math.max(0, Math.min(99, s.ac.value)),
		passivePerception: clamp(s.passives.perception, 0, 99),
		passiveInsight: clamp(s.passives.insight, 0, 99),
		passiveInvestigation: clamp(s.passives.investigation, 0, 99),
		initiative: clamp(s.initiative, -20, 40),
		...(s.initiativeDice ? {initiativeDice: s.initiativeDice} : {}),
		speed: clamp(s.speed.walk || 0, 0, 999),
		spellDc: s.spellcasting.classes.find(b => b.dc != null)?.dc ?? null,
		pending: Math.min(9999, res.pending),
		slots: s.spellcasting.slots.slice(0, 9),
		pact: s.spellcasting.pact?.count ? {level: clamp(s.spellcasting.pact.level, 0, 9), count: clamp(s.spellcasting.pact.count, 0, 20)} : null,
		resources: s.resources.filter(r => !r.unlimited).slice(0, 20)
			.map(r => ({name: String(r.name).slice(0, 80), max: Math.min(999, r.max), used: Math.min(999, spentUses(char.state, r))})),
	};
}
