// What a text says about rolls: "You have Advantage on Strength checks and Strength saving throws", "you can treat a d20
// roll of 9 or lower as a 10", "you can reroll the die". Features, states and items use the same sentences. A text that
// names a condition for the roll ("against being frightened") gives the condition too, and then the player decides. A
// sentence with another form gives nothing.
import {MAX_SENTENCE} from "./feature-text.js";
import {concentrationBonus} from "./text-concentration.js";
import {ABILITIES, SKILLS, abilityMod, lc} from "../util.js";

const ABILITY = "(?:strength|dexterity|constitution|intelligence|wisdom|charisma)";
const SKILL_NAMES = Object.keys(SKILLS).join("|");
const JOIN = "(?:, (?:and |or )?| and | or )";
const NAMES = `${ABILITY}(?:${JOIN}${ABILITY})*(?:-based)?`;
const IN_SKILLS = `(?:${ABILITY} )?\\((?:${SKILL_NAMES})(?:(?:, | or | and |, or |, and )(?:${SKILL_NAMES}))*\\)`;

const abilityOf = word => ABILITIES.find(ability => word.startsWith(ability));
const abilitiesIn = text => [...new Set((text.match(new RegExp(ABILITY, "g")) || []).map(abilityOf))];
const skillsIn = text => (text.match(new RegExp(`\\b(?:${SKILL_NAMES})\\b`, "g")) || []).map(skill => `skill.${skill}`);

/** [form of the thing that has advantage, match => targets]. The text is in lower case. */
const THINGS = [
	[new RegExp(`^(?:all |your )?(?:ability )?checks? (?:and|or) (?:all |your )?saving throws?$`), () => ["check", "save"]],
	[/^(?:all |any |every |your |an? )?(?:ability )?checks?$/, () => ["check"]],
	[/^(?:all |any |every |your |a )?saving throws?$/, () => ["save"]],
	[/^death saving throws?$/, () => ["deathSave"]],
	[new RegExp(`^(?:all |any |your |an? )?(${NAMES}) saving throws?$`), ([, names]) => abilitiesIn(names).map(ability => `save.${ability}`)],
	[new RegExp(`^(?:all |any |your |an? )?(${NAMES})(?: ability)? checks?$`), ([, names]) => abilitiesIn(names).map(ability => `check.${ability}`)],
	[
		new RegExp(`^(?:all |any |your )?(${NAMES}) (?:ability )?checks? and saving throws?$`),
		([, names]) => abilitiesIn(names).flatMap(ability => [`check.${ability}`, `save.${ability}`]),
	],
	[new RegExp(`^(?:all |any |your |an? )?(${IN_SKILLS}(?:${JOIN}${IN_SKILLS})*) checks?$`), ([, names]) => skillsIn(names)],
	// "Intimidation checks", without the ability
	[new RegExp(`^(?:all |any |your |an? )?((?:${SKILL_NAMES})(?:${JOIN}(?:${SKILL_NAMES}))*) checks?$`), ([, names]) => skillsIn(names)],
	[/^(?:your |all )?initiative(?: (?:rolls?|checks?))?$/, () => ["initiative"]],
	[/^(?:all |any |an |your )?attack rolls?$/, () => ["attack", "spellAttack"]],
	[/^(?:a |any )?d20 tests?$/, () => ["attack", "spellAttack", "check", "save"]],
];

const targetsOf = thing => {
	for (const [form, read] of THINGS) {
		const match = form.exec(thing);
		if (match) return read(match);
	}
	return null;
};

const GIVES = /^you(?: also| always)? (?:have|gain|make|suffer|gain the benefit of) ((?:dis)?advantage) on (.{5,300})$/i;
/** "You have advantage on Strength checks, but disadvantage on Dexterity checks" has two rules. */
const OTHER_MODE = /,? (?:but|and|although|though)(?: also)? (?=(?:you (?:also )?)?(?:(?:have|gain|suffer) )?(?:dis)?advantage on\b)/i;
/** Such words at the end of a sentence are about both rules. */
const FOR_ALL = /^(?:while|when|whenever|if|unless|as long as|within)\b/i;
/** The words that start the condition of the roll. */
const CONDITION = /,? (?=(?:against|to|that|made|when|where|while|if|unless|related|involving|you (?:make|are forced)|caused|imposed|from|of|on|in|provided|whenever|as long as|within)\b)/g;

/** The targets of a list of things, "Strength checks and Strength saving throws", or null when one of them is unknown. */
function readThings (text) {
	const whole = targetsOf(text);
	if (whole) return whole;
	// "an Intelligence or Wisdom check or a Constitution saving throw" has two things.
	for (const between of [/,? (?:and|or) (?:on )?|, (?:on )?/, /,? (?:and|or) (?=an? )/]) {
		const parts = text.split(between);
		const targets = parts.length > 1 ? parts.map(targetsOf) : [null];
		if (targets.every(Boolean)) return [...new Set(targets.flat())];
	}
	return null;
}

/** The targets of a list of rolls in a text: "attack rolls and saving throws", or null when one of them is unknown. */
export const rollTargets = text => (text.length > MAX_SENTENCE ? null : readThings(lc(text).replace(/\b(?:its|their|all of your) /g, "")));

/** Nobody plays an incapacitated character, so this is no condition. */
const HARMLESS = / (?:unless you (?:have the incapacitated condition|are incapacitated)|(?:while|if|as long as) you (?:aren't|are not) incapacitated)$/i;
/** "Thanks to your athleticism, you have", "your instincts are so honed that you have" */
const OPENING = /^(?:(?:thanks to|because of|due to|by|at|starting at|beginning at|also) [^,]{3,60}, )?(?:[^,.]{3,60} (?:is|are) so [a-z]+ that )?(?=you )/i;
/** "Your innate defenses grant you advantage on" */
const GRANTED = /^your [a-z' -]{3,60} grants? you (?=(?:dis)?advantage on\b)/i;
/** Other forms of the same rule: [form, usual words]. */
const OTHER_FORMS = [
	[/^(?:in addition|additionally|also), (?=when(?:ever)? you make\b)/i, ""],
	[/^(when(?:ever)? you make an?)(?: ranged| melee) (?=attack roll with this\b)/i, (all, start) => start.replace(/ an?$/, " an ")],
	[/^when(?:ever)? you make (an? [^,.]{5,80}? (?:check|saving throw)), you can choose to have (advantage) on the (?:check|roll|save)(?: \(no action required\))?$/i,
		"you have $2 on $1 when you choose it"],
	[/^when(?:ever)? you make (an? [^.]{5,160}?), you have ((?:dis)?advantage) on (?:the|that) (?:check|roll|save|saving throw|attack roll)$/i,
		"you have $2 on $1"],
	[/^(attack rolls) (?:you make|made) with this (?:magic )?weapon have ((?:dis)?advantage) (?=(?:if|when|while|against)\b)/i, "you have $2 on $1 made with this weapon "],
	[/^you have (a \+\d+ bonus) to any roll to (?=(?:resist|end)\b)/i, "you have $1 to saving throws to "],
];
const inUsualForm = sentence => OTHER_FORMS.reduce((text, [form, usual]) => text.replace(form, usual), sentence);
const toRule = sentence => inUsualForm(sentence.replace(/\.$/, "")).replace(GRANTED, "you have ").replace(HARMLESS, "").replace(OPENING, "");
/** ", and you have resistance to poison damage" is no part of the condition. */
const NEXT_RULE = /,? and (?:you (?:have|are|gain|can|take)|take |they have|magic can't|spell attack|creatures? have|the [^,]{3,40} glow)\b.*$/i;

/** "advantage on Intimidation checks and resistance to radiant damage": another reader knows the second part. */
const AND_DEFENSE = /(?<=\b(?:checks?|throws?|rolls?)),? and (?:(?:resistance|immunity)|makes its wearer (?:resistant|immune)) to .*$/i;

/**
 * What has advantage or disadvantage: {mode, targets, condition}, or null. `targets` are the ones of an effect, and also "check.str" for the
 * checks with one ability and "deathSave". `condition` has the words of the text, or null for each such roll.
 */
export function advantageOf (sentence) {
	const [, word, text] = GIVES.exec(toRule(sentence).replace(AND_DEFENSE, "")) || [];
	if (!text) return null;
	const mode = lc(word);
	const words = lc(text);
	const whole = readThings(words);
	if (whole) return {mode, targets: whole, condition: null};
	for (const match of words.matchAll(CONDITION)) {
		const targets = readThings(words.slice(0, match.index));
		if (targets) return {mode, targets, condition: text.slice(match.index).replace(/^,? /, "").replace(NEXT_RULE, "")};
	}
	return null;
}

// ---------- The lowest roll, and rolls that the player repeats ----------

/** "When you make a Charisma (Persuasion) check, you can treat a d20 roll of 9 or lower as a 10." */
const LOWEST = new RegExp("^(?:when(?:ever)?|if) you (?:[^,.]{3,40} and )?(?:make|roll) (.{5,160}?),? "
	+ "(?:you (?:can |may )?(?:choose to )?)?"
	+ "(?:treat (?:an?|any) (?:d20 )?roll of \\d+ or lower(?: on (?:the|your) (?:d20|die))? as (?:if you (?:had )?rolled )?an?"
	+ "|change a roll of \\d+ or lower to an?) (\\d+)\\b", "i");
/** "When you roll a 1 on the d20 for an attack roll, you can reroll the die and must use the new roll." */
const LUCKY = /^when(?:ever)? you roll a 1 on (?:the d20 (?:for|of) )?(.{5,120}), you can reroll the (?:die|d20)\b/i;
/** "If you fail a saving throw, you can reroll it", "whenever you make a saving throw and fail, you can spend 1 ki point to reroll it" */
const FAILED = /^(?:additionally, )?(?:if|when(?:ever)?) you (?:fail (.{5,120}?)|make (.{5,120}?) and fail), you can (?:.{3,60} to )?reroll (?:it|the (?:die|d20|roll|check|save|saving throw))\b/i;
/** Reliable Talent: the skills with a proficiency. */
const WITH_PROFICIENCY = /^an ability check that (?:lets you add your proficiency bonus|uses one of your skill or tool proficiencies)$/i;

/** "If your total for a Strength check or Strength saving throw is less than your Strength score, you can use that score in place of the total." */
const AT_LEAST = new RegExp(`^(?:.{3,40}, )?if your total for an? (.{5,80}?) is (?:less|lower) than your (${ABILITY}) score, `
	+ "you can use (?:that|your [a-z]+) score\\b", "i");

/** "You gain a +5 bonus to Strength (Athletics) checks made to climb or swim." Without a condition, the number is in the value. */
const BONUS = /^you(?: also)? (?:have|gain) an? \+(\d{1,2}) bonus (?:to|on) (.{5,200})$/i;

/** "You add 1d10 to your Initiative rolls", "When you roll initiative, you can roll 1d10 and add the number rolled to the total" */
const INITIATIVE_DIE = [
	/^you (?:can )?add (?:an? )?(\d?d\d+) to (?:your )?initiative(?: rolls?)?(?: at the start of (?:every|each) combat)?$/i,
	/^when(?:ever)? you roll (?:for )?initiative, you (?:can )?(?:roll|add) (?:an? )?(\d?d\d+)(?: and add (?:it|the (?:number rolled|result)))? to (?:the (?:total|roll|result)|(?:your )?initiative(?: roll)?)$/i,
];

/** A die that the character always adds to its initiative, in the form of `rollsOf`, or null. */
function initiativeDieOf (line) {
	const die = INITIATIVE_DIE.map(form => form.exec(line)?.[1]).find(Boolean);
	return die ? {changes: [{target: "initiative", dice: `+${/^d/i.test(die) ? "1" : ""}${lc(die)}`}], notes: []} : null;
}

/** What the roll is for. The kind of weapon and the use of an item are no such condition: text-effects.js counts them. */
const PURPOSE = /^(?:(?:you )?(?:make|made) (?!with\b|using\b)|that |to |against |related |involving )/i;

/** "an Intelligence or a Wisdom check" */
const ONE_OR_OTHER = new RegExp(`\\b(?:an? )?(${ABILITY}) or an? (?=${ABILITY} (?:check|sav))`, "gi");

/** "an Intelligence check using a skill in which you have proficiency" */
const WITH_SKILL = /^(.{5,60}?) (using (?:a|any) (?:skill|tool)s? .{5,60})$/i;

/** The rolls that such a sentence is about: {targets, condition}, or null. */
function rollsIn (text) {
	if (WITH_PROFICIENCY.test(text)) return {targets: ["proficient"], condition: null};
	const words = lc(text);
	const whole = readThings(words) || readThings(words.replace(/ or an? | or |, an? /g, " and ").replace(/^an? /, ""));
	if (whole) return {targets: whole, condition: null};
	const found = advantageOf(`You have advantage on ${text.replace(ONE_OR_OTHER, "$1 or ")}`);
	if (found) return {targets: found.targets, condition: found.condition};
	const [, roll, skill] = WITH_SKILL.exec(text) || [];
	const targets = roll && readThings(lc(roll));
	return targets ? {targets, condition: skill} : null;
}

/** The note for a bonus that counts only for some rolls of a kind, in the form of `rollsOf`, or null. */
function bonusOf (line) {
	const note = concentrationBonus(line);
	if (note) return {changes: [], notes: [note]};
	const [, value, about] = BONUS.exec(line) || [];
	const {targets, condition} = (about && advantageOf(`You have advantage on ${about}`)) || {};
	return PURPOSE.test(condition || "") ? {changes: [], notes: [{targets, condition, kind: "bonus", value: Number(value)}]} : null;
}

/** "Whenever you roll Initiative, you can reroll the d20 if the number rolled is 9 or lower" */
const REROLL_LOW = /^when(?:ever)? you (?:make an? )?([^,.]{4,60}), you can reroll the d20 if (?:the number rolled|the number|it) is (?:an? )?(\d+) or lower$/i;
/** "The minimum number of hit points you regain from the roll equals twice your Constitution modifier (minimum of 2)" */
const HIT_DIE_AT_LEAST = /\broll a hit die\b.*\bthe minimum number of hit points you regain from the roll equals twice your ([a-z]+) modifier \(minimum of 2\)$/i;

/** "You have disadvantage on attack rolls against demons and on saving throws against their spells": each roll has its own words. */
const SAME_MODE = new RegExp("^(you (?:also )?have ((?:dis)?advantage) on [^,.]{3,60}\\b(?:(?:against|to|made|that) [^,.]{3,80}?"
	// Words behind the last roll that say when it counts can count for all of them.
	+ "|(?:rolls|throws|checks)(?! and on [^.]{0,200}\\b(?:when|while|if|that)\\b))) and on (?=[^,.]{0,40}\\b(?:rolls?|throws?|checks?)\\b)", "i");

/** The advantage and the disadvantage of a sentence with one or both, as a list, or null. */
function modesOf (sentence) {
	const [first, ...rest] = sentence.replace(/\.$/, "").replace(SAME_MODE, "$1 and $2 on ").split(OTHER_MODE);
	const parts = [first, ...rest.map(part => `you have ${part.replace(/^(?:you )?(?:also )?(?:(?:have|gain|suffer) )?/i, "")}`)];
	const found = parts.map(advantageOf);
	if (!found[0]) return null;
	const {condition: last} = found.at(-1) || {};
	const forAll = FOR_ALL.test(last || "") ? last : null;
	return found.filter(Boolean).map(one => ({...one, condition: one.condition || forAll}));
}

/** The modes as what `rollsOf` gives. */
function fromModes (modes) {
	return {
		changes: modes.filter(({condition}) => !condition).flatMap(({mode, targets}) => targets.map(target => ({target, mode}))),
		notes: modes.filter(({condition}) => condition).map(({mode, targets, condition}) => ({targets, kind: mode, condition})),
	};
}

/**
 * What a sentence says about the rolls of the character: {changes, notes}, or null. `changes` are advantages, disadvantages and dice that always
 * count, in the form of an effect. `notes` are for the player: {targets, kind, condition, value?}. `kind` is "advantage", "disadvantage",
 * "lowest" (a lower roll counts as `value`), "lucky" (a 1 can be rolled again) or "failed" (a failed roll can be rolled
 * again) or "bonus" (`value` is added, and it can be a function for the number). The target "proficient" stands for the skills and tools with a proficiency.
 */
export function rollsOf (sentence) {
	const modes = modesOf(sentence);
	if (modes) return fromModes(modes);
	const line = inUsualForm(sentence.replace(/\.$/, ""));
	const [, total, ability] = AT_LEAST.exec(line) || [];
	const least = total && rollsIn(total);
	if (least) return {changes: [], notes: [{...least, kind: "atLeast", value: ({scores}) => scores[abilityOf(lc(ability))]}]};
	const [, again, lowRoll] = REROLL_LOW.exec(line) || [];
	const rolled = again && rollsIn(again.replace(/^roll initiative$/i, "initiative rolls"));
	if (rolled) return {changes: [], notes: [{...rolled, kind: "gets", value: `roll a ${lowRoll} or lower on the d20 again`}]};
	const [, healing] = HIT_DIE_AT_LEAST.exec(line) || [];
	if (healing) {
		const value = ({scores}) => Math.max(2, 2 * abilityMod(scores[abilityOf(lc(healing))]));
		return {changes: [], notes: [{targets: ["hitDice"], condition: null, kind: "atLeast", value}]};
	}
	const [, low, value] = LOWEST.exec(line) || [];
	const [, one] = LUCKY.exec(line) || [];
	const [, failed, madeAndFailed] = FAILED.exec(line) || [];
	const about = low || one || failed || madeAndFailed;
	const rolls = about && rollsIn(about);
	if (!rolls) return initiativeDieOf(line) || bonusOf(line);
	const kind = (low && "lowest") || (one && "lucky") || "failed";
	return {changes: [], notes: [{...rolls, kind, ...(value ? {value: Number(value)} : {})}]};
}
