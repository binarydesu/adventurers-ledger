// Concentration saves after damage. A hit does not end anything by itself: it opens a check with its damage.
// The check keeps the hit points from before and after the hit, so that a mistyped damage can be corrected in
// one place and the hit points follow. All functions change the play state that they get.

import {abilityMod} from "../util.js";
import {damageWildShape} from "./companions.js";
import {diesAtOnce, markDead} from "./damage.js";
import {proficiencyRoll} from "./proficiency.js";
import {endOwnEffects, forgetTimer} from "./spell-effects.js";

/** Open checks that a character keeps. An older one drops out. */
export const CHECK_LIMIT = 5;

/** The DC of the Constitution saving throw: 10 or half the damage, whichever is higher. 2024 stops at 30. */
export function concentrationDc (damage, ruleset) {
	const dc = Math.max(10, Math.floor(damage / 2));
	return ruleset === "2024" ? Math.min(30, dc) : dc;
}

/** The hit points that damage can change: the own pool and the pool of a Wild Shape form. */
export function hpSnapshot (s) {
	return {hp: {current: s.hp.current ?? null, temp: s.hp.temp || 0}, wildShape: s.wildShape ? {...s.wildShape} : null};
}

/** The part of a form that damage can change. A form without its own pool takes no part in a hit. */
const pool = snapshot => (snapshot.wildShape?.pool ? `${snapshot.wildShape.form}:${snapshot.wildShape.hp}` : "");

const same = (a, b) => a.hp.current === b.hp.current && a.hp.temp === b.hp.temp && pool(a) === pool(b);

/** The Constitution save bonus, or its roll with proficiency dice. In a Wild Shape form, the Constitution of the form counts. */
export function concentrationSave (sheet, form) {
	const {con} = sheet.saves;
	if (!form) return con.dice ?? con.total;
	const effects = sheet.effectBonus.save + sheet.effectBonus["save.con"];
	const fromForm = abilityMod(form.abil[2]) + (con.prof ? sheet.pb : 0) + effects;
	const printed = Number(form.saves.find(([k]) => k === "con")?.[1]) + effects;
	// The number of the form has no die. It counts when it is better than the own one.
	if (printed > fromForm) return printed;
	return con.prof && sheet.pbDie ? proficiencyRoll(sheet.pb, fromForm, [{bonus: sheet.pb, times: 1}]) : fromForm;
}

/** The open checks for the spell that the character concentrates on now. */
export function pendingChecks (s) {
	return s.concentration ? (s.concentrationChecks || []).filter(c => c.spell === s.concentration) : [];
}

// The id of a check that the "−" button opened. It marks the check, so that the next click can add to it.
const STEP = "step-";

/**
 * Call this after the damage is applied. `before` is the snapshot from before it. `step` is a click on the "−"
 * button: clicks in a row are one hit, so they share one save.
 */
export function noteHit (s, {id, damage, before, step = false}) {
	if (!s.concentration || !(damage >= 1)) return;
	const open = pendingChecks(s);
	const last = open.at(-1);
	const n = Math.trunc(damage);
	const after = hpSnapshot(s);
	if (step && last?.id.startsWith(STEP) && same(last.after, before)) {
		s.concentrationChecks = [...open.slice(0, -1), {...last, damage: Math.min(9999, last.damage + n), after}];
		return;
	}
	const check = {id: step ? `${STEP}${id}` : id, spell: s.concentration, damage: Math.min(9999, n), before, after};
	s.concentrationChecks = [...open, check].slice(-CHECK_LIMIT);
}

const find = (s, id) => pendingChecks(s).find(c => c.id === id);

/** True when nothing changed the hit points since this hit, so that a new damage can replace the old one. */
export function canAdjustHp (s, id) {
	const check = find(s, id);
	return Boolean(check) && same(hpSnapshot(s), check.after);
}

export function closeCheck (s, id) {
	s.concentrationChecks = pendingChecks(s).filter(c => c.id !== id);
}

/**
 * Set the damage of a check to `damage`. If the hit points are as this hit left them, they are worked out
 * again from before the hit ({adjusted: true}). Otherwise only the save changes. Damage 0 removes the check.
 */
export function correctHit (s, id, damage, ownMax) {
	const check = find(s, id);
	if (!check) return {adjusted: false};
	const n = Math.max(0, Math.min(9999, Math.trunc(Number(damage) || 0)));
	const adjusted = canAdjustHp(s, id);
	let after = check.after;
	if (adjusted) {
		// The form comes back only when its pool took the hit. Otherwise it stays as it is now.
		const from = structuredClone(check.before);
		if (!from.wildShape?.pool) from.wildShape = s.wildShape;
		const next = damageWildShape({...s, ...from}, n, ownMax).state;
		s.hp = {...s.hp, ...next.hp};
		s.wildShape = next.wildShape;
		// The marks of a sudden death belong to the damage.
		if (diesAtOnce(from, n, ownMax)) markDead(s);
		else if (diesAtOnce(from, check.damage, ownMax)) s.deathSaves = {success: 0, fail: 0};
		after = hpSnapshot(s);
	}
	if (!n) closeCheck(s, id);
	else s.concentrationChecks = pendingChecks(s).map(c => (c.id === id ? {...c, damage: n, after} : c));
	return {adjusted};
}

/** All open checks were one hit, for example a damage that was typed in two steps. */
export function mergeHits (s) {
	const open = pendingChecks(s);
	if (open.length < 2) return;
	const last = open[open.length - 1];
	const damage = Math.min(9999, open.reduce((sum, c) => sum + c.damage, 0));
	s.concentrationChecks = [{...last, damage, before: open[0].before}];
}

/** Start or end the concentration. The open saves and the own effects belonged to the old one. */
export function setConcentration (s, spell) {
	s.concentration = spell;
	s.concentrationChecks = [];
	forgetTimer(s, "concentration");
	endOwnEffects(s);
}
