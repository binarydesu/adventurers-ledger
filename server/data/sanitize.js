// Defensive JSON handling for 5etools data and (untrusted) homebrew uploads.

import {jsonNestingDepth} from "../http.js";

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export class DataError extends Error {}

/**
 * Parse JSON text while dropping keys that could lead to prototype pollution
 * when objects are later merged (e.g. by `_copy` handling), and enforce a depth limit.
 */
export function safeJsonParse (text, {maxDepth = 64, maxBytes = Infinity} = {}) {
	if (typeof text !== "string") throw new DataError("Invalid data");
	if (maxBytes < Infinity && new TextEncoder().encode(text).length > maxBytes) throw new DataError("File too large");
	if (jsonNestingDepth(text) > maxDepth + 1) throw new DataError("Data nested too deeply");
	let parsed;
	try {
		parsed = JSON.parse(text, (key, value) => (FORBIDDEN_KEYS.has(key) ? undefined : value));
	} catch {
		throw new DataError("Invalid JSON");
	}
	assertMaxDepth(parsed, maxDepth);
	return parsed;
}

/** Iterative depth check (no recursion, so it cannot overflow the stack itself). */
export function assertMaxDepth (root, maxDepth) {
	const stack = [[root, 0]];
	while (stack.length) {
		const [node, depth] = stack.pop();
		if (node === null || typeof node !== "object") continue;
		if (depth > maxDepth) throw new DataError("Data nested too deeply");
		for (const v of Array.isArray(node) ? node : Object.values(node)) {
			if (v !== null && typeof v === "object") stack.push([v, depth + 1]);
		}
	}
}

/** True if a string is a plausible, non-dangerous identifier for sources/ids. */
export function isSafeToken (str, maxLen = 80) {
	return typeof str === "string" && str.length > 0 && str.length <= maxLen && /^[A-Za-z0-9 _.:'()\-]+$/.test(str);
}
