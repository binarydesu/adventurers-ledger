// Damage and death: what a resistance leaves of a hit, and what a death save or a hit at 0 hit points does. The
// functions with `s` change the play state that they get.

/**
 * What is left of `amount` damage of a type: {damage, reason}. An immunity leaves nothing, a resistance half, rounded
 * down. `reason` is "immune", "resist" or null. Damage without a type stays as it is.
 */
export function resistedDamage (amount, type, {resist = [], immune = []} = {}) {
	if (type && immune.includes(type)) return {damage: 0, reason: "immune"};
	if (type && resist.includes(type)) return {damage: Math.floor(amount / 2), reason: "resist"};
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
