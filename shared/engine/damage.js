// Damage and death: what a resistance leaves of a hit, and what a death save or a hit at 0 hit points does. The
// functions with `s` change the play state that they get.
import {DAMAGE_TYPES} from "../util.js";

/** The damage types of a list of resistances, also of an entry such as "all damage except psychic". */
export function typesIn (list) {
	const all = list.filter(entry => entry.startsWith("all damage")).map(entry => entry.slice("all damage except ".length).split(", "));
	return DAMAGE_TYPES.filter(type => list.includes(type) || all.some(except => !except.includes(type)));
}

/**
 * What is left of `amount` damage of a type: {damage, reason}. An immunity leaves nothing, a resistance half, rounded
 * down. `reason` is "immune", "resist" or null. Damage without a type stays as it is.
 */
export function resistedDamage (amount, type, {resist = [], immune = []} = {}) {
	if (type && typesIn(immune).includes(type)) return {damage: 0, reason: "immune"};
	if (type && typesIn(resist).includes(type)) return {damage: Math.floor(amount / 2), reason: "resist"};
	return {damage: amount, reason: null};
}

const mark = (n, more) => Math.min(3, (n || 0) + more);

/**
 * A death save. 10 or more is a success, less is a failure. A natural 1 counts as two failures. A natural 20 gives
 * 1 hit point and clears the marks. Returns "up", "success" or "failure".
 */
export function applyDeathSave (s, {natural, total}) {
	const {success = 0, fail = 0} = s.deathSaves || {};
	if (natural === 20) {
		s.hp.current = 1;
		s.deathSaves = {success: 0, fail: 0};
		return "up";
	}
	const ok = natural !== 1 && total >= 10;
	s.deathSaves = ok ? {success: mark(success, 1), fail} : {success, fail: mark(fail, natural === 1 ? 2 : 1)};
	return ok ? "success" : "failure";
}

/** Damage at 0 hit points is a failed death save. */
export function hitWhileDown (s) {
	const {success = 0, fail = 0} = s.deathSaves || {};
	s.deathSaves = {success, fail: mark(fail, 1)};
}

/** Healing: the hit points of the Wild Shape form while there are any, else those of the character. */
export function applyHeal (s, amount, max) {
	if (s.wildShape?.pool) {
		s.wildShape.hp = Math.min(s.wildShape.hpMax, s.wildShape.hp + amount);
		return;
	}
	s.hp.current = Math.min(max, (s.hp.current ?? max) + amount);
	if (s.hp.current > 0) s.deathSaves = {success: 0, fail: 0};
}
