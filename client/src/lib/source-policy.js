// The rules that a character plays with: the sources and the variants of its party, or its own.

/**
 * The rules that apply to a character: the allowed sources of its party (if any) or its own, and the variants of the rules
 * that the party plays. Without a party, the rule for critical hits is the one of the character.
 */
export function effectivePolicy (char, party) {
	const policy = party?.sourcePolicy || char?.sourcePolicy || {mode: "all", list: []};
	const variants = party ? party.variants : char?.criticalRule && {critical: char.criticalRule};
	return variants ? {...policy, variants} : policy;
}
