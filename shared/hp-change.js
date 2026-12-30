// Changes of the hit points of a figure without a sheet: a monster, an NPC or a sidekick. Pure functions.

const KINDS = ["damage", "heal", "set", "temp", "setTemp", "revert"];
export const MAX_TEMP_HP = 999;

const isAmount = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
const isDelta = n => Number.isInteger(n) && Math.abs(n) <= 9999;
const clamp = (value, max) => Math.max(0, Math.min(max, value));

/**
 * The hit points {hp, tempHp} after a change {kind, n}, or null for a change that is not valid. Damage takes temporary
 * hit points first. "temp" gives new ones, which do not add up: the higher number stays. "setTemp" writes the number.
 * "revert" takes a step back: {kind, hp, tempHp} has how much each value changes.
 */
export function changeHp ({hp, tempHp = 0}, max, op = {}) {
	const {kind, n} = op;
	if (!KINDS.includes(kind)) return null;
	if (kind === "revert") {
		if (!isDelta(op.hp) || !isDelta(op.tempHp)) return null;
		return {hp: clamp(hp + op.hp, max), tempHp: clamp(tempHp + op.tempHp, MAX_TEMP_HP)};
	}
	if (!isAmount(n, kind === "temp" || kind === "setTemp" ? MAX_TEMP_HP : 9999)) return null;
	if (kind === "temp") return {hp, tempHp: Math.max(tempHp, n)};
	if (kind === "setTemp") return {hp, tempHp: n};
	if (kind !== "damage") return {hp: clamp(kind === "heal" ? hp + n : n, max), tempHp};
	const fromTemp = Math.min(tempHp, n);
	// The DM can give a monster more hit points than its maximum. Damage must not take them away.
	return {hp: Math.max(0, hp - (n - fromTemp)), tempHp: tempHp - fromTemp};
}
