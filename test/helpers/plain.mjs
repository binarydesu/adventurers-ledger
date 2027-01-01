/** A value as plain data, so that a Map, a Set and a pattern can be compared. */
export function plain (value) {
	if (value instanceof Map) return [...value].map(plain);
	if (value instanceof Set) return [...value].map(plain);
	if (Array.isArray(value)) return value.map(plain);
	if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, plain(inner)]));
	return typeof value === "function" ? String(value) : value;
}
