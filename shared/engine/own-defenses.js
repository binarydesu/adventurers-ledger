// The resistances, immunities and vulnerabilities that the player adds by hand, for what the app cannot know. The kinds have the
// names of the lists of the sheet.
import {DAMAGE_TYPES, uniq} from "../util.js";

export const DEFENSE_KINDS = ["resist", "immune", "vulnerable", "conditionImmune"];
/** The name of a condition in lower case. Homebrew has own conditions, and the server does not know the data. */
const CONDITION_RE = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} '\u2019().,:+&/-]{0,59}$/u;

/** Whether the kind of an entry can have this value: a damage type, or the name of a condition. */
export function isDefense (kind, value) {
	if (typeof value !== "string" || !DEFENSE_KINDS.includes(kind)) return false;
	return kind === "conditionImmune" ? CONDITION_RE.test(value) && value === value.toLowerCase() : DAMAGE_TYPES.includes(value);
}

/** The entries of a character that count: [{kind, value}]. The document can come from anywhere. */
export function ownDefenses (char) {
	return (Array.isArray(char?.customDefenses) ? char.customDefenses : []).filter(e => e && isDefense(e.kind, e.value));
}

/** What the player can choose for a kind. A disease is no condition of the data, but the data uses it as one. */
export function defenseOptions (idx, kind) {
	if (kind !== "conditionImmune") return DAMAGE_TYPES;
	const conditions = Array.isArray(idx?.bundle?.condition) ? idx.bundle.condition : [];
	const names = conditions.map(c => (typeof c?.name === "string" ? c.name.toLowerCase().trim() : ""));
	return uniq([...names, "disease"]).filter(name => isDefense(kind, name)).sort();
}
