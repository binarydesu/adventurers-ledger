// The entries of FEATURE_PROFICIENCIES that a character has: proficiencies that the books give only as text.
import {FEATURE_PROFICIENCIES} from "../curated.js";

const lc = s => String(s ?? "").toLowerCase();
const isOfYear = (rule, ruleset) => !rule.ruleset || rule.ruleset === ruleset;

/** The rules for the named features, see `namedFeatures`. Only features of classes count. */
export function rulesOfFeatures (named, ruleset) {
	const hasFeature = rule => named.some(n => n.origin === "class" && lc(n.name) === lc(rule.feature) && (!rule.cls || rule.cls === n.cls));
	return FEATURE_PROFICIENCIES.filter(rule => rule.feature && isOfYear(rule, ruleset) && hasFeature(rule));
}

/** The rules for a subclass. `cls` is the name of the class in lower case, and `level` its level. */
export function rulesOfSubclass ({subclass, cls, level}, ruleset) {
	const names = [lc(subclass.name), lc(subclass.shortName)];
	const isFor = rule => rule.cls === cls && names.includes(lc(rule.subclass)) && level >= (rule.level || 1);
	return FEATURE_PROFICIENCIES.filter(rule => rule.subclass && isOfYear(rule, ruleset) && isFor(rule));
}
