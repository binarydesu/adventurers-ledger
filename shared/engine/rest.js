// Short and long rests: the new play state, what a rest changes, and whether a state is still the one after a
// rest, so that the sheet can undo it. What a rest does to the counters is in counters.js.
import {newState, validateState} from "../character.js";
import {setConcentration} from "./concentration.js";
import {newDayCounters, restCounters, usesLeft} from "./counters.js";
import {spentPoints} from "./spell-points.js";

const freeDice = (state, die, total) => Math.max(0, total - Math.min(total, state.hitDiceUsed?.[die] || 0));

/**
 * The hit dice that a long rest gives back, per die. 2024 gives all of them back. 2014 gives back half of the total
 * number, at least one. The larger dice come back first.
 */
export function hitDiceRegained (hitDice, used, ruleset) {
	const spent = die => Math.min(hitDice[die], used?.[die] || 0);
	if (ruleset === "2024") return Object.fromEntries(Object.keys(hitDice).map(die => [die, spent(die)]));
	let left = Math.max(1, Math.floor(Object.values(hitDice).reduce((a, b) => a + b, 0) / 2));
	return Object.fromEntries(Object.keys(hitDice).sort((a, b) => Number(b.slice(1)) - Number(a.slice(1))).map(die => {
		const back = Math.min(left, spent(die));
		left -= back;
		return [die, back];
	}));
}

/** The hit points of one spent hit die. The 2024 rules give at least 1. The 2014 rules name no minimum above 0. */
export const hitDieHeal = (total, ruleset) => Math.max(ruleset === "2024" ? 1 : 0, total);

/**
 * The play state after a rest. `hitDice` are the dice that the player rolled in a short rest: {die, total}, where
 * `total` has the Constitution modifier. With `newDay`, items get charges back. `regained` has the rolled numbers
 * of those that roll them: resource id -> number. The state of `char` stays as it is.
 */
export function restState (char, sheet, kind, {hitDice = [], newDay = false, regained = {}} = {}) {
	const s = {...newState(), ...structuredClone(char.state || {})};
	// The state can have more spent than there is, for example when the character lost levels. Only what there is comes back.
	for (const [die, n] of Object.entries(s.hitDiceUsed)) s.hitDiceUsed[die] = Math.min(sheet.hitDice[die] || 0, n);
	restCounters(s, sheet.resources, kind);
	s.pactUsed = 0;
	// An effect ends at the rest that its player chose. A long rest also ends what a short rest ends.
	const ends = new Set((sheet.effects || []).filter(e => e.until === kind || (e.until && kind === "long")).map(e => e.id));
	s.activeEffects = s.activeEffects.filter(id => !ends.has(id));
	if (newDay) newDayCounters(s, sheet.resources, regained);
	if (kind === "short") {
		for (const {die, total} of hitDice) {
			if (!freeDice(s, die, sheet.hitDice[die] || 0)) continue;
			s.hitDiceUsed[die] = (s.hitDiceUsed[die] || 0) + 1;
			s.hp.current = Math.min(sheet.hp.max, (s.hp.current ?? sheet.hp.max) + hitDieHeal(total, char.ruleset));
		}
		if (s.hp.current > 0) s.deathSaves = {success: 0, fail: 0};
		return s;
	}
	const back = hitDiceRegained(sheet.hitDice, s.hitDiceUsed, char.ruleset);
	for (const [die, n] of Object.entries(back)) if (n) s.hitDiceUsed[die] = s.hitDiceUsed[die] - n;
	s.exhaustion = Math.max(0, s.exhaustion - 1);
	// 2014: exhaustion 4 halves the maximum. The rest fills up to the maximum that applies after it.
	s.hp.current = char.ruleset === "2014" && s.exhaustion < 4 ? sheet.hp.whole ?? sheet.hp.max : sheet.hp.max;
	s.hp.temp = 0;
	s.slotsUsed = [0, 0, 0, 0, 0, 0, 0, 0, 0];
	delete s.spellPoints;
	s.deathSaves = {success: 0, fail: 0};
	setConcentration(s, null);
	s.wildShape = null;
	return s;
}

/**
 * What differs between two play states, for the preview of a rest. Each change has a `kind` and its numbers.
 * Counts of uses are the free ones.
 */
export function restChanges (before, after, sheet) {
	const a = {...newState(), ...before};
	const b = {...newState(), ...after};
	const out = [];
	const hp = s => s.hp.current ?? sheet.hp.max;
	if (hp(a) !== hp(b)) out.push({kind: "hp", from: hp(a), to: hp(b)});
	if ((a.hp.temp || 0) !== (b.hp.temp || 0)) out.push({kind: "temp", from: a.hp.temp || 0, to: b.hp.temp || 0});
	for (const [die, total] of Object.entries(sheet.hitDice)) {
		const [from, to] = [freeDice(a, die, total), freeDice(b, die, total)];
		if (from !== to) out.push({kind: "hitDice", die, from, to});
	}
	const {slots = [], points} = sheet.spellcasting || {};
	if (points) {
		const [from, to] = [spentPoints(a, slots), spentPoints(b, slots)];
		if (from.left !== to.left) out.push({kind: "spellPoints", from: from.left, to: to.left});
		for (const level of from.high) if (!to.high.includes(level)) out.push({kind: "highSlot", level});
	} else slots.forEach((max, i) => {
		const back = Math.min(max, a.slotsUsed[i] || 0) - Math.min(max, b.slotsUsed[i] || 0);
		if (back) out.push({kind: "slots", level: i + 1, count: back});
	});
	const pact = sheet.spellcasting?.pact;
	const pactBack = pact ? Math.min(pact.count, a.pactUsed || 0) - Math.min(pact.count, b.pactUsed || 0) : 0;
	if (pactBack) out.push({kind: "pact", count: pactBack});
	for (const r of sheet.resources) {
		if (r.unlimited) continue;
		const [from, to] = [usesLeft(a, r), usesLeft(b, r)];
		if (from !== to) out.push({kind: "resource", id: r.id, name: r.name, from, to});
	}
	if (a.exhaustion !== b.exhaustion) out.push({kind: "exhaustion", from: a.exhaustion, to: b.exhaustion});
	if (a.concentration && !b.concentration) out.push({kind: "concentration", spell: a.concentration});
	for (const e of sheet.effects || []) if (a.activeEffects.includes(e.id) && !b.activeEffects.includes(e.id)) out.push({kind: "effect", name: e.name});
	if (a.wildShape && !b.wildShape) out.push({kind: "wildShape", name: a.wildShape.name || ""});
	if ((a.deathSaves.success || a.deathSaves.fail) && !b.deathSaves.success && !b.deathSaves.fail) out.push({kind: "deathSaves"});
	return out;
}

/** The same text for the same content, whatever the order of the keys. */
function stable (value) {
	if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
	if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
	return JSON.stringify(value) ?? "null";
}

/** Whether two play states are the same after the check of the server. A state that it refuses is never the same. */
export function samePlayState (a, b) {
	try {
		return stable(validateState(a)) === stable(validateState(b));
	} catch {
		return false;
	}
}
