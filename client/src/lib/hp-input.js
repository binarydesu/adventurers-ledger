// Typed changes of hit points and of counters such as Lay on Hands. A sign says what to do:
// "-5" is damage, "+8" is healing, "=12" sets the value, and "t4" gives temporary hit points.
// A damage can name its type: "-10 fire". The first letters are enough when only one type starts with them.
// This file has no React code, so tests can run it.
import {DAMAGE_TYPES} from "../../../shared/util.js";

const DASHES = /[−–—]/g;

/** The damage type that starts with `text`, or null when none or more than one does. */
function damageTypeOf (text) {
	const fits = DAMAGE_TYPES.filter(type => type.startsWith(text.toLowerCase()));
	return fits.length === 1 ? fits[0] : null;
}

/**
 * Read an input such as "-5", "+8" or "-10 fire". `fallbackKind` is used when the text has no sign. Returns
 * {kind, n} with the `type` of a damage that names one, or null.
 */
export function parseHpText (text, fallbackKind = "damage") {
	if (typeof text !== "string") return null;
	const m = /^([+\-=]|t)?\s*(\d{1,4})(?:\s*([a-z]{2,12}))?$/i.exec(text.replace(DASHES, "-").trim());
	if (!m) return null;
	const n = Number(m[2]);
	const sign = m[1]?.toLowerCase();
	const kind = sign === "-" ? "damage" : sign === "+" ? "heal" : sign === "=" ? "set" : sign === "t" ? "temp" : fallbackKind;
	if (!["damage", "heal", "set", "temp"].includes(kind)) return null;
	if (!n && kind !== "set") return null;
	if (m[3]) {
		const type = kind === "damage" ? damageTypeOf(m[3]) : null;
		return type ? {kind, n, type} : null;
	}
	return {kind, n};
}

/** The current hit points. A lower maximum, for example from the books that a party allows, also caps them. */
export function currentHp (state, max) {
	const cur = state?.hp?.current ?? max;
	return max > 0 ? Math.min(cur, max) : cur;
}

/**
 * The parts of a hit point bar in percent. The bar is as long as the larger of the maximum and current plus temporary hit
 * points. The color (`level`) counts against the maximum only, so many temporary hit points never make a healthy
 * character look hurt.
 */
export function hpBar (cur, max, temp = 0) {
	const scale = Math.max(max, cur + temp) || 1;
	const share = max > 0 ? cur / max : 0;
	const width = Math.max(0, Math.min(100, (cur / scale) * 100));
	return {level: share <= 0.25 ? "crit" : share <= 0.5 ? "low" : "", width, tempWidth: Math.max(0, Math.min(100 - width, (temp / scale) * 100))};
}

/** Apply a change to a state object (it changes `s` in place). `max` is the hit point maximum. */
export function applyHpOp (s, max, op) {
	if (!op || !Number.isInteger(op.n) || op.n < 0) return;
	const current = currentHp(s, max);
	if (op.kind === "damage") {
		const fromTemp = Math.min(s.hp.temp || 0, op.n);
		s.hp.temp = (s.hp.temp || 0) - fromTemp;
		s.hp.current = Math.max(0, current - (op.n - fromTemp));
	} else if (op.kind === "heal") {
		s.hp.current = Math.min(max, current + op.n);
		if (s.hp.current > 0) s.deathSaves = {success: 0, fail: 0};
	} else if (op.kind === "temp") {
		s.hp.temp = Math.max(s.hp.temp || 0, op.n);
	} else if (op.kind === "set") {
		s.hp.current = Math.min(max, op.n);
		if (s.hp.current > 0) s.deathSaves = {success: 0, fail: 0};
	}
}

/** Read an input for a counter: "-3", "+2", "=5" or a plain number (which sets the remaining uses). Returns the new remaining uses or null. */
export function parseCounterText (text, remaining, max) {
	if (typeof text !== "string") return null;
	const m = /^([+\-=])?\s*(\d{1,6})$/.exec(text.replace(DASHES, "-").trim());
	if (!m) return null;
	const n = Number(m[2]);
	const next = m[1] === "-" ? remaining - n : m[1] === "+" ? remaining + n : n;
	return Math.max(0, Math.min(max, next));
}
