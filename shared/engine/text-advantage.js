// Advantage that a text gives: "You have Advantage on Strength checks and Strength saving throws." Features, states and
// items use the same sentences. A text that names a condition for the roll ("against being frightened") gives the
// condition too, and then the player decides. A sentence with another form gives nothing.
import {ABILITIES, SKILLS, lc} from "../util.js";

const ABILITY = "(?:strength|dexterity|constitution|intelligence|wisdom|charisma)";
const SKILL_NAMES = Object.keys(SKILLS).join("|");
const JOIN = "(?:, (?:and |or )?| and | or )";
const NAMES = `${ABILITY}(?:${JOIN}${ABILITY})*`;
const IN_SKILLS = `(?:${ABILITY} )?\\((?:${SKILL_NAMES})(?:(?:, | or | and |, or |, and )(?:${SKILL_NAMES}))*\\)`;

const abilityOf = word => ABILITIES.find(ability => word.startsWith(ability));
const abilitiesIn = text => [...new Set((text.match(new RegExp(ABILITY, "g")) || []).map(abilityOf))];
const skillsIn = text => (text.match(new RegExp(`\\b(?:${SKILL_NAMES})\\b`, "g")) || []).map(skill => `skill.${skill}`);

/** [form of the thing that has advantage, match => targets]. The text is in lower case. */
const THINGS = [
	[new RegExp(`^(?:all |your )?(?:ability )?checks? (?:and|or) (?:all |your )?saving throws?$`), () => ["check", "save"]],
	[/^(?:all |any |every |your )?(?:ability )?checks?$/, () => ["check"]],
	[/^(?:all |any |every |your |a )?saving throws?$/, () => ["save"]],
	[/^death saving throws?$/, () => ["deathSave"]],
	[new RegExp(`^(?:all |any |your |an? )?(${NAMES}) saving throws?$`), ([, names]) => abilitiesIn(names).map(ability => `save.${ability}`)],
	[new RegExp(`^(?:all |any |your |an? )?(${NAMES})(?: ability)? checks?$`), ([, names]) => abilitiesIn(names).map(ability => `check.${ability}`)],
	[
		new RegExp(`^(?:all |any |your )?(${NAMES}) (?:ability )?checks? and saving throws?$`),
		([, names]) => abilitiesIn(names).flatMap(ability => [`check.${ability}`, `save.${ability}`]),
	],
	[new RegExp(`^(?:all |any |your |an? )?(${IN_SKILLS}(?:${JOIN}${IN_SKILLS})*) checks?$`), ([, names]) => skillsIn(names)],
	[/^(?:your |all )?initiative(?: rolls?)?$/, () => ["initiative"]],
	[/^(?:all |your )?attack rolls?$/, () => ["attack", "spellAttack"]],
];

const targetsOf = thing => {
	for (const [form, read] of THINGS) {
		const match = form.exec(thing);
		if (match) return read(match);
	}
	return null;
};

const GIVES = /^you(?: also| always)? (?:have|gain|make|gain the benefit of) advantage on (.{5,300})$/i;
/** The words that start the condition of the roll. */
const CONDITION = /,? (?=(?:against|to|that|made|when|while|if|related|involving|you make|caused|imposed|for|from|of|on|in|provided|whenever|as long as|within)\b)/g;

/** The targets of a list of things, "Strength checks and Strength saving throws", or null when one of them is unknown. */
function readThings (text) {
	const whole = targetsOf(text);
	if (whole) return whole;
	const parts = text.split(/,? and (?:on )?|, (?:on )?/);
	const targets = parts.length > 1 ? parts.map(targetsOf) : [null];
	return targets.every(Boolean) ? [...new Set(targets.flat())] : null;
}

/**
 * What has advantage: {targets, condition}, or null. `targets` are the ones of an effect, and also "check.str" for the
 * checks with one ability and "deathSave". `condition` has the words of the text, or null for each such roll.
 */
export function advantageOf (sentence) {
	const [, text] = GIVES.exec(sentence) || [];
	if (!text) return null;
	const words = lc(text);
	const whole = readThings(words);
	if (whole) return {targets: whole, condition: null};
	for (const match of words.matchAll(CONDITION)) {
		const targets = readThings(words.slice(0, match.index));
		if (targets) return {targets, condition: text.slice(match.index).replace(/^,? /, "")};
	}
	return null;
}
