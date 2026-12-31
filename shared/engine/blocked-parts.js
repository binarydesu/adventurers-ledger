// The parts of a character that a source list switches off, for example the one of a party. The character keeps them, and
// they come back outside the party. The species, the class and the background stay on in every party.
import {makeSourceFilter} from "./sources.js";
import {evaluate} from "./evaluate.js";

/** An answer is one value, a list of values, or {feat} for a feat instead of higher scores. */
const valuesOf = answer => [answer].flat().map(value => value?.feat ?? value);

/** What the player has chosen in all Decisions: [{name, source}]. `gives` is what an option brings, if its label does not name it. */
function chosenParts ({choices, pools}) {
	return [...choices, ...pools].flatMap(({value: answer, options = []}) => {
		const values = new Set(valuesOf(answer));
		const chosen = options.filter(option => values.has(option.value)).map(({gives, label, source}) => gives || {name: label, source});
		return chosen.filter(({source}) => source);
	});
}

/**
 * [{name, source}] without doubles, in the order of the Decisions. The Decisions are the place where the list takes effect,
 * so this module asks them: it calculates the character as if all sources were allowed.
 */
export function blockedParts (char, idx, policy) {
	if (!policy || !["whitelist", "blacklist"].includes(policy.mode)) return [];
	const isAllowed = makeSourceFilter(policy);
	const chosen = chosenParts(evaluate(char, idx, {sourcePolicy: {...policy, mode: "all", list: []}}));
	const blocked = chosen.filter(({source}) => !isAllowed(source));
	return [...new Map(blocked.map(part => [`${part.name}|${part.source}`, part])).values()];
}
