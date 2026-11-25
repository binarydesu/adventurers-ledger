// Typed changes of hit points and of counters such as Lay on Hands. A sign says what to do:
// "-5" is damage, "+8" is healing, "=12" sets the value, and "t4" gives temporary hit points.
// This file has no React code, so tests can run it.

const DASHES = /[−–—]/g;

/** Read an input such as "-5" or "+8". `fallbackKind` is used when the text has no sign. Returns {kind, n} or null. */
export function parseHpText (text, fallbackKind = "damage") {
	if (typeof text !== "string") return null;
	const m = /^([+\-=]|t)?\s*(\d{1,4})$/i.exec(text.replace(DASHES, "-").trim());
	if (!m) return null;
	const n = Number(m[2]);
	const sign = m[1]?.toLowerCase();
	const kind = sign === "-" ? "damage" : sign === "+" ? "heal" : sign === "=" ? "set" : sign === "t" ? "temp" : fallbackKind;
	if (!["damage", "heal", "set", "temp"].includes(kind)) return null;
	if (!n && kind !== "set") return null;
	return {kind, n};
}

/** Apply a change to a state object (it changes `s` in place). `max` is the hit point maximum. */
export function applyHpOp (s, max, op) {
	if (!op || !Number.isInteger(op.n) || op.n < 0) return;
	const current = s.hp.current ?? max;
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
