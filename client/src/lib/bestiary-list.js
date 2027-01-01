// A monster list of the Bestiary of 5etools as the monsters of an encounter.
import {asRow} from "../components/party/encounter-monsters.js";
import {ENCOUNTER_LIMITS} from "../../../shared/encounter-plan.js";

/** "ghost|xyz" as a text: "ghost (XYZ)". The rules data does not have the real name. */
const nameOfKey = key => key.replace(/\|([^|]*)$/, (_, source) => ` (${source.toUpperCase()})`);

/**
 * `list` is [{key, count, changed}] from static/site-encounters.js, and `byKey` has the monsters of the data. Gives
 * `monsters` for the encounter and what the user must know: `missing` and `changed` are names, and `tooMany` says that the
 * encounter has no room for all monsters.
 */
export function planFrom (list, byKey) {
	const counts = new Map();
	for (const {key, count} of list) counts.set(key, (counts.get(key) || 0) + count);
	const known = [...counts].filter(([key]) => byKey.has(key));
	const names = (some, nameOf) => [...new Set(some.map(nameOf))];
	return {
		monsters: known.slice(0, ENCOUNTER_LIMITS.monsters).map(([key, count]) => asRow(byKey.get(key), count)),
		missing: names([...counts.keys()].filter(key => !byKey.has(key)), nameOfKey),
		changed: names(list.filter(m => m.changed && byKey.has(m.key)), m => byKey.get(m.key).name),
		tooMany: known.length > ENCOUNTER_LIMITS.monsters || known.some(([, count]) => count > ENCOUNTER_LIMITS.count),
	};
}
