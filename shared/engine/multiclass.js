// The ability scores that a character needs to multiclass into a class, or out of it.

const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];
/** The 2024 rules ask for this score in the primary ability of the class. */
const PRIMARY_MINIMUM = 13;

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const listOf = v => (Array.isArray(v) ? v : []);

/** The abilities of an object with the score that each needs: [[ability, score]]. `scoreOf` reads a value of the object. */
function wanted (obj, scoreOf) {
	if (!isObj(obj)) return [];
	const pairs = Object.keys(obj).filter(k => ABILITIES.includes(k)).map(k => [k, Number(scoreOf(obj[k]))]);
	return pairs.filter(([, score]) => score > 0);
}

/**
 * The requirement of a class as {all: [[ability, score]], any: [[[ability, score]]]}, or null for none.
 * Every pair of `all` is needed. Of the groups in `any`, one must be complete.
 *
 * The data has two forms. `multiclassing.requirements` lists abilities that are all needed, and under "or"
 * abilities of which one is enough. A 2024 class has no such field: its `primaryAbility` is a list of
 * choices, and each choice names the abilities that are needed together.
 */
export function multiclassRequirement (cls) {
	const req = cls?.multiclassing?.requirements;
	if (isObj(req)) {
		const all = wanted(req, v => v);
		const any = listOf(req.or).flatMap(group => wanted(group, v => v).map(pair => [pair]));
		return all.length || any.length ? {all, any} : null;
	}
	const primary = choice => wanted(choice, v => (v === true ? PRIMARY_MINIMUM : 0));
	const choices = listOf(cls?.primaryAbility).map(primary).filter(pairs => pairs.length);
	if (!choices.length) return null;
	return choices.length === 1 ? {all: choices[0], any: []} : {all: [], any: choices};
}

export function meetsRequirement (requirement, scores) {
	if (!requirement) return true;
	const met = pairs => pairs.every(([ability, score]) => (scores[ability] ?? 0) >= score);
	return met(requirement.all) && (!requirement.any.length || requirement.any.some(met));
}

/** The requirement in short words, for example "STR 13 or DEX 13". */
export function requirementText (requirement) {
	if (!requirement) return "";
	const words = pairs => pairs.map(([ability, score]) => `${ability.toUpperCase()} ${score}`).join(" & ");
	return [words(requirement.all), requirement.any.map(words).join(" or ")].filter(Boolean).join(" & ");
}
