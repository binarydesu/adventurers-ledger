// Numbers from character documents and from the data. Both are untrusted, so a wrong value never reaches a sum.

/** A whole number between `min` and `max`. `fallback` stands for everything that is no number. */
export function clampInt (value, min, max, fallback) {
	const n = Math.trunc(Number(value));
	if (!Number.isFinite(n)) return fallback;
	return Math.max(min, Math.min(max, n));
}

/** A number of the data, also as text such as "+10". Everything else counts as 0. */
export const dataNumber = v => (["number", "string"].includes(typeof v) && Number.isFinite(Number(v)) ? Number(v) : 0);

export const sum = numbers => numbers.reduce((a, b) => a + b, 0);
