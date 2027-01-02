// What a text promises: the values and rolls that its sentences name for the character. This module must not use the
// readers of the texts, because `only-text.js` checks with it what the readers miss.
import {READING, blocksOf} from "./feature-text.js";

/** The number and what it belongs to stand in one part of the sentence. */
const SAME_PART = String.raw`(?:(?!, (?:(?:and|but) )?(?:you|your)\b)[^.]){0,60}`;
const NUMBER = String.raw`(?:\+ ?\d+|\bbonus(?! actions?\b)|\badd|\bplus|(?<!can't )\bincreases?)\b${SAME_PART}`;
const MODE = "(?:walking|flying|swimming|climbing|burrowing|walk|fly|swim|climb|burrow)";
const DAMAGE = "(?:acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder)";
const CONDITION = "(?:charmed|frightened|poisoned|diseased|paralyzed|petrified|stunned|blinded|deafened|prone|exhausted)";
const SENSE = "(?:darkvision|blindsight|tremorsense|truesight)";
const YOU = String.raw`\byou (?:also |now )?`;

/** A pattern of its parts, each tried in any case of the letters. The parts are templates with String.raw. */
const anyOf = (...parts) => new RegExp(parts.join("|"), "i");
const {raw} = String;

/** The sentence is about somebody else, not about the character. */
const OF_OTHERS = anyOf(
	raw`\b(?:the|that|this|each|one|another|chosen|an?) (?:target|creature|ally|enemy|attacker|vehicle|ship|object|servant|homunculus)\b`,
	raw`\b(?:the|that|this|your|its) (?:beast|companion|mount|steed|spirit|drake|familiar|steel defender)\b`,
	raw`\b(?:allies|creatures)\b`,
	raw`\bits (?:ac|speed|attack|damage|hit points)\b`,
);

/**
 * The kinds of values. `form` finds a sentence with one, `not` leaves a sentence out, and `facets` names the parts of the
 * sheet that show such a value (see only-text.js).
 */
export const PROMISES = {
	ac: {
		form: anyOf(raw`${NUMBER}\b(?:ac|armor class)\b`, raw`\byour (?:base )?(?:ac|armor class) (?:is|equals|becomes|increases|can't be (?:less|lower))`),
		not: /\bagainst (?:your|the target's|its) (?:ac|armor)|\battack rolls? (?:against|equals|exceeds)|\bspell save dc/i,
		facets: ["ac"],
	},
	hp: {
		form: /\byour (?:current hit points and )?hit points? maximum (?:also |and current hit points |each )?(?:increases?|is increased)/i,
		not: /\breduced|\bdecreas/i,
		facets: ["hp"],
	},
	speed: {
		form: anyOf(
			raw`\byour (?:base )?(?:${MODE} )?speed (?:also )?(?:increases|is increased|becomes|is now|equals)`,
			raw`${YOU}(?:have|gain)\b[^.]{0,40}\b${MODE} speed`,
			raw`\bbonus to (?:your )?speed`,
		),
		facets: ["speed"],
	},
	initiative: {
		form: anyOf(raw`${NUMBER}.{0,20}\binitiative\b`, raw`\broll(?:ing)? initiative\b[^.]*\b(?:add|bonus)\b`),
		not: /\bdon't add\b|\bafter you roll initiative\b/i,
		facets: ["initiative"],
	},
	save: {
		form: anyOf(raw`${NUMBER}\b(?:saving throws?|saves?)\b`),
		not: /\b(?:saving throw|save) dcs?\b|\bon a (?:failed|successful) save\b|\bdc\b|\bsubtract/i,
		facets: ["saves"],
	},
	check: {
		form: anyOf(raw`${NUMBER}(?:\([a-z ]+\) |\b)checks?\b`),
		not: /\bproficiency with (?:this|these)\b/i,
		facets: ["skills", "initiative"],
	},
	advantage: {
		form: anyOf(raw`(?<!\b(?:if|feet of|can hear|can see|can't hear|can't see|against) )${YOU}`
			+ raw`(?:have|gain|(?:can )?give yourself|make [^.]{1,60} with) advantage\b`),
		facets: ["rolls"],
	},
	resist: {
		form: anyOf(raw`${YOU}(?:have|gain) (?:[a-z]+ )?resistance\b`, raw`\bgain[^.]{0,40} resistance to (?:${DAMAGE}|all)\b`),
		not: /\bignores?\b/i,
		facets: ["resist"],
	},
	immune: {
		form: anyOf(raw`${YOU}(?:are|become|have|gain)[^.]{0,20}\bimmun(?:e|ity)\b`, raw`\byou can't be (?:magically )?(?:${CONDITION}|put to sleep)`),
		not: /\bto gain this benefit\b|\baged\b|\bif you already have\b/i,
		facets: ["immune"],
	},
	sense: {
		form: anyOf(raw`${YOU}(?:have|gain)\b[^.]{0,40}\b${SENSE}\b`, raw`\b(?:range|radius) of your ${SENSE}\b`, raw`\byour ${SENSE}\b[^.]*\bincrease`),
		facets: ["senses"],
	},
	attack: {
		form: anyOf(raw`${NUMBER}\battack rolls?\b`),
		not: /\bsubtract|\bagainst (?:ranged |melee )?attack rolls?\b/i,
		facets: ["attacks", "spellcasting"],
	},
	attackAbility: {
		form: anyOf(
			raw`\byou (?:can|may|must) (?:choose to )?(?:use|add) (?:your|its|the) [^.]{3,40}\bmodifier\b[^.]*`
				+ raw`\b(?:instead of|in place of|rather than)\b[^.]*\b(?:strength|dexterity)\b`,
		),
		not: /^(?![^.]*\battack)|\b(?:checks?|saving throws?)\b/i,
		facets: ["attacks"],
	},
	damage: {
		form: anyOf(raw`${NUMBER}\bdamage rolls?\b`, raw`\b(?:deals?|takes?) (?:an )?(?:extra|additional) (?:\d|${DAMAGE}|damage)`),
		not: /\badd or subtract\b/i,
		facets: ["attacks", "spellcasting", "classDice"],
	},
	reach: {form: /\byour reach\b[^.]*\bincrease|\breach (?:is|increases)\b[^.]*\b(?:greater|more|by)\b/i, facets: ["attacks"]},
	critical: {form: /\bcritical hit on a roll of\b/i, facets: ["critical"]},
	proficiency: {
		form: anyOf(
			raw`${YOU}(?:have|gain|learn)\b[^.]{0,30}\b(?:proficiency (?:in|with)|expertise)\b`,
			raw`\byou (?:also |can )?(?:know|learn|speak)\b[^.]{0,40}\blanguages?\b(?! spell)`,
			raw`\bproficiency bonus is doubled\b`,
		),
		not: /\bif you (?:are|have) proficien|\bin which you have expertise\b|\blearn how to use\b/i,
		facets: ["proficiencies", "skills", "saves"],
	},
};

/** These describe what somebody else has or does as well, so their sentence must name only the character. */
const MUST_BE_OWN = new Set(["ac", "hp", "speed", "initiative", "save", "check", "attack", "resist", "immune"]);

/** A part of an entry that is a feature of its own. */
const isOther = ({type}) => /^ref(?:ClassFeature|SubclassFeature|Optionalfeature)$/.test(type || "");

/** The kinds of values in a sentence. */
export function promisesOf (sentence, kinds = PROMISES) {
	const isAboutOthers = OF_OTHERS.test(sentence);
	return Object.keys(kinds).filter(kind => {
		const {form, not} = kinds[kind];
		return form.test(sentence) && !not?.test(sentence) && !(isAboutOthers && MUST_BE_OWN.has(kind));
	});
}

/** All promises of the entries of a feature: [{kind, sentence}]. */
export function promisesIn (entries, kinds = PROMISES) {
	const lines = blocksOf("", entries, READING.asWritten, isOther).flatMap(block => block.lines);
	return lines.flatMap(sentence => promisesOf(sentence, kinds).map(kind => ({kind, sentence})));
}
