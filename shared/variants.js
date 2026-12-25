// The variants of the rules that the DM chooses for a party. They count for all characters of the party. A party stores
// {kind: value}, and only the kinds that differ from the standard rules. The engine gets them as `sourcePolicy.variants`.
import {SKILL_VARIANTS} from "./engine/curated.js";

/**
 * Each kind with its values. The settings of the party show one list for each kind. The texts are `variant.<kind>`,
 * `variant.<kind>.hint` and `variant.<kind>.<value>` in en.js. The names of books are in `SKILL_VARIANTS`.
 */
export const VARIANTS = {
	__proto__: null,
	skills: Object.keys(SKILL_VARIANTS),
	spells: ["points"],
	proficiency: ["dice"],
	rests: ["heroic", "gritty"],
	honor: ["on"],
	sanity: ["on"],
};

const isObj = v => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const fits = (kind, value) => typeof value === "string" && VARIANTS[kind].includes(value);

/** The known variants of untrusted data, or null when there is none. Everything else is left out. */
export function readVariants (input) {
	if (!isObj(input)) return null;
	const known = Object.keys(VARIANTS).filter(kind => Object.hasOwn(input, kind) && fits(kind, input[kind]));
	return known.length ? Object.fromEntries(known.map(kind => [kind, input[kind]])) : null;
}

/** True when every part of `input` is a known variant. null and an empty value mean the standard rules. */
export const areVariants = input => input === null || (isObj(input) && Object.keys(input).every(kind => kind in VARIANTS && (input[kind] == null || input[kind] === "" || fits(kind, input[kind]))));
