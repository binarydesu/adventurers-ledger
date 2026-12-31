// Damage and death: what a resistance leaves of a hit, and what a death save or a hit at 0 hit points does. The
// functions with `s` change the play state that they get.
import {DAMAGE_TYPES} from "../util.js";

/** The damage types of a list of resistances, also of an entry such as "all damage except psychic". */
export function typesIn (list) {
	const all = list.filter(entry => entry.startsWith("all damage")).map(entry => entry.slice("all damage except ".length).split(", "));
	return DAMAGE_TYPES.filter(type => list.includes(type) || all.some(except => !except.includes(type)));
}

/** Whether a list of defenses counts for damage of a type. Damage without a type counts only for "all damage". */
const hasType = (list, type) => (type ? typesIn(list).includes(type) : list.includes("all damage"));

/**
 * What is left of `amount` damage of a type: {damage, reason}. An immunity leaves nothing. A resistance leaves half, rounded
 * down, and then a vulnerability doubles it. `reason` is "immune", "resist", "vulnerable", "both" or null.
 */
export function resistedDamage (amount, type, {resist = [], immune = [], vulnerable = []} = {}) {
	if (hasType(immune, type)) return {damage: 0, reason: "immune"};
	const [isHalf, isDouble] = [hasType(resist, type), hasType(vulnerable, type)];
	const half = isHalf ? Math.floor(amount / 2) : amount;
	const reason = (isHalf && isDouble && "both") || (isHalf && "resist") || (isDouble && "vulnerable") || null;
	return {damage: isDouble ? 2 * half : half, reason};
}

/** The lists that count for each `reason` of `resistedDamage`. */
const KINDS_OF_REASON = {immune: ["immune"], resist: ["resist"], vulnerable: ["vulnerable"], both: ["resist", "vulnerable"]};

/** The names of what gives the defense that counted, from the `defenseSources` of the sheet. */
export function defenseNames (reason, type, {defenseSources = {}}) {
	const sources = (KINDS_OF_REASON[reason] || []).flatMap(kind => Object.entries(defenseSources[kind] || {}));
	return [...new Set(sources.filter(([value]) => hasType([value], type)).flatMap(([, names]) => names))];
}

/** The types whose damage differs from the damage without a type, sorted. */
export function specialTypes (defense) {
	const plain = resistedDamage(100, null, defense).damage;
	return DAMAGE_TYPES.filter(type => resistedDamage(100, type, defense).damage !== plain).sort();
}

/**
 * Whether so much damage kills at once: what is left at 0 hit points is as high as the maximum. `state` is the play state
 * before the damage. A Wild Shape form with hit points takes the damage first, and then temporary hit points do.
 */
export function diesAtOnce ({hp, wildShape}, damage, max) {
	const ofForm = wildShape?.pool ? wildShape.hp : 0;
	const current = Math.max(0, Math.min(max, hp.current ?? max));
	return max > 0 && damage - ofForm - (hp.temp || 0) - current >= max;
}

export const markDead = s => {
	s.deathSaves = {success: 0, fail: 3};
};

const mark = (n, more) => Math.min(3, (n || 0) + more);

/**
 * A death save. 10 or more is a success, less is a failure. A natural 1 counts as two failures. A natural 20 gives
 * 1 hit point and clears the marks. A feature can give that for a lower number too (`critical`). Returns "up", "success" or "failure".
 */
export function applyDeathSave (s, {natural, total, critical = 20}) {
	const {success = 0, fail = 0} = s.deathSaves || {};
	if (natural >= critical) {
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

/**
 * The character after its maximum of hit points has changed for good, for example at a new level. The damage that it has
 * stays the same, so the hit points go up and down with the maximum. A character at 0 hit points stays there.
 */
export function withSameDamage (char, maxBefore, maxAfter) {
	const current = char.state?.hp?.current;
	if (current == null || current <= 0) return char;
	const hitPoints = Math.min(maxAfter, Math.max(1, current + maxAfter - maxBefore));
	return {...char, state: {...char.state, hp: {...char.state.hp, current: hitPoints}}};
}
