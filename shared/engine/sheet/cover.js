// Cover against attacks: a bonus to the armor class and to Dexterity saving throws, in both rules versions. The player sets it as
// a part of the play state, and a feature can give it too. Two kinds of cover do not add up: the better one counts.
import {labeled, named as part} from "../parts.js";

export const COVER = new Map([["half", 2], ["three-quarters", 5]]);

/** The cover that counts: {kind, value, part}, or null. */
export function coverOf ({char, effects}) {
	const own = char.state?.cover;
	const all = [
		...(COVER.has(own) ? [{kind: own, value: COVER.get(own), part: labeled(`cover.${own}`, COVER.get(own))}] : []),
		...effects.filter(({rule}) => COVER.has(rule.cover))
			.map(({rule: {cover}, named: {name}}) => ({kind: cover, value: COVER.get(cover), part: part(name, COVER.get(cover))})),
	];
	return all.sort((a, b) => b.value - a.value)[0] || null;
}

/** The cover as a list of parts for the armor class and for a Dexterity saving throw. */
export const coverParts = facts => [coverOf(facts)?.part].filter(Boolean);
