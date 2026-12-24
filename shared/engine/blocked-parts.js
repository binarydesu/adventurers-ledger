// The parts of a character that the source list of a party switches off. The character keeps them, and they come back
// outside the party. The species, the class and the background stay on in every party.
import {makeSourceFilter} from "./sources.js";

/** [{name, source}] without doubles, in the order of the character. */
export function blockedParts (char, idx, policy) {
	const isAllowed = makeSourceFilter(policy);
	const out = new Map();
	const look = (kinds, key) => {
		const found = typeof key === "string" ? kinds.map(k => idx[k]?.get(key)).find(Boolean) : null;
		if (found?.source && !isAllowed(found.source)) out.set(`${found.name}|${found.source}`, {name: found.name, source: found.source});
	};
	const played = new Set((char.levels || []).map(l => l.class));
	for (const [cls, key] of Object.entries(char.subclasses || {})) if (played.has(cls)) look(["subclasses"], key);
	for (const value of [...Object.values(char.choices || {}), ...Object.values(char.pools || {})]) for (const key of [value].flat()) look(["subclasses", "feats", "optionalfeatures", "spells", "subraces"], key);
	return [...out.values()];
}
