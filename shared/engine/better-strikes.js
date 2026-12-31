// The features that improve the unarmed strike of the character, such as "Your unarmed strikes deal 1d6 ...". They stand
// only in the text. The module reads sentences of a fixed form and never the name of a feature.
import {ABILITY, abilityOf} from "./ability-words.js";
import {isLimited, wordsBehind} from "./attack-limits.js";
import {longerReach} from "./attack-reach.js";
import {hasCondition, timeOf} from "./attack-time.js";
import {columnDie} from "./class-dice.js";
import {averageOf} from "./damage-text.js";
import {DIE, TYPE} from "./damage-words.js";
import {blocksOf, findForm, READING} from "./feature-text.js";
import {dieAtLevel, emptyHandsDie, fullDie, laterParagraphs} from "./level-dice.js";
import {isOnlyForDamage, otherAbilityIn, ownAbilityIn} from "./natural-weapon-forms.js";
import {PICKED_ONCE} from "./pick-words.js";
import {lc} from "../util.js";

// "When you deal damage with an Unarmed Strike, you can deal Bludgeoning damage equal to a roll of your … die plus …"
const STRIKE_DIE = `(?:${DIE}|(?:a roll of |one roll of )?your (?<column>[a-z' ]{1,40}?) die)`;
const STRIKE_ABILITY = `your (?<ability>${ABILITY})(?<both> or dexterity)? modifier`;
const STRIKE_TYPE = `(?:${TYPE} )?`;
const WITH_STRIKE = "^(?:if|when(?:ever)?) you (?:deal damage|hit) (?:(?:a|the) (?:target|creature) )?with (?:an|your) unarmed strikes?"
	+ "(?: and deal damage(?: with it)?)?, (?:you (?:can )?deal|you can have the strike deal|the strike deals) ";
/** "…, instead of the normal damage", or the end of the sentence. */
const NOT_NORMAL = "(?:,? instead of (?:the )?(?:strike's )?normal damage\\b|(?=\\.))";
/** What can follow the damage: the end of the sentence, "on a hit", or another effect. */
const STRIKE_END = "(?: on a hit)?(?:\\.|$|(?=,? and )|, instead of the normal damage\\b)";
const BETTER_STRIKES = [
	// "When you hit with your unarmed strike, you can deal piercing damage equal to 1d6 + your Strength modifier"
	`${WITH_STRIKE}${STRIKE_TYPE}damage equal to ${STRIKE_DIE} (?:\\+|plus) ${STRIKE_ABILITY}${NOT_NORMAL}`,
	// "When you hit with your unarmed strike, you can deal 1d6 + your Strength modifier piercing damage"
	`${WITH_STRIKE}${STRIKE_DIE} (?:\\+|plus) ${STRIKE_ABILITY} ${STRIKE_TYPE}damage${NOT_NORMAL}`,
	// "Your unarmed strikes deal damage equal to 1d6 + your Strength modifier"
	`^your unarmed strikes? (?:can )?deals? ${STRIKE_TYPE}damage equal to ${STRIKE_DIE} (?:\\+|plus) ${STRIKE_ABILITY}${STRIKE_END}`,
	// "Your unarmed strikes deal 1d4 bludgeoning damage"
	`^your unarmed strikes? (?:can )?deals? ${DIE}(?: (?:\\+|plus) ${STRIKE_ABILITY})? (?:in |as )?${STRIKE_TYPE}damage${STRIKE_END}`,
	// "Your unarmed strikes deal 1d6 slashing damage + your Strength modifier"
	`^your unarmed strikes? (?:can )?deals? ${DIE} ${TYPE} damage (?:\\+|plus) ${STRIKE_ABILITY}${STRIKE_END}`,
	// "Your unarmed strike uses a d4 for damage"
	`^your unarmed strikes? uses? an? ${DIE} for damage\\b`,
	// "Your damage for an unarmed strike is 1d6 slashing damage"
	`^your damage (?:for|with) (?:an|your) unarmed strikes? is ${DIE} ${TYPE} damage\\b`,
	// "The damage die of your unarmed strikes becomes a d6"
	`^the damage die (?:of|for) your unarmed strikes? becomes an? ${DIE}(?:\\.|$|,? and |, or )`,
	// "Your unarmed strikes count as natural weapons and deal 1d6 slashing damage"
	`^your unarmed strikes? (?:counts?|are considered) (?:as )?[a-z' ]{1,60} and deals? ${DIE} ${TYPE} damage${STRIKE_END}`,
	// "You can roll a d6 in place of the normal damage of your unarmed strike"
	`^you can (?:roll|use) (?:an? )?(?:${DIE}|your (?<column>[a-z' ]{1,40}?) die)`
		+ ` in place of the normal damage (?:of|for) your unarmed strikes?\\b`,
	// "The armor's gauntlets turn unarmed strikes with your hands into magic weapons that deal slashing damage, with a +1 bonus
	// to attack and damage rolls and a damage die of 1d8"
	`^(?:the|this|these|your) [^.,;:]{3,60} turns? (?:your )?unarmed strikes?(?: with your hands)? into (?:magic(?:al)? )?weapons that deal ${TYPE} damage,`
		+ `(?: with an? \\+\\d+ bonus to (?:the )?attack and damage rolls)?,? (?:and|with) a damage die of ${DIE}(?=\\.|$)`,
].map(form => new RegExp(form, "i"));

/** "This die changes as you gain monk levels, as shown in the Martial Arts column of the Monk table." */
const CHANGES_WITH_CLASS = /\b(?:(?:die|damage|this) )?(?:changes|increases) as you gain (?:[a-z' ]{1,30} )?levels\b(?:, as shown in the (?<column>[a-z' ]{1,40}) column\b)?/i;
const WITH_DEXTERITY = new RegExp([
	// "You can use Dexterity instead of Strength for the attack and damage rolls of your unarmed strikes."
	"\\b(?:use|using) (?:your )?dexterity (?:modifier )?(?:instead of|in place of) (?:your )?strength (?:modifier )?"
		+ "for the attack and damage rolls of your unarmed strikes?\\b",
	// "Your unarmed strikes count as having the finesse property."
	"\\bcounts? as having the finesse (?:weapon )?property\\b",
	// "You can use Strength or Dexterity for their attack and damage rolls."
	"\\bcan use (?:your )?strength or dexterity (?:modifier )?for (?:the|their) attack and damage rolls\\b",
	// "You can use your Dexterity modifier rather than your Strength modifier, as if they were finesse weapons."
	"\\bcan use (?:your )?dexterity (?:modifier )?(?:instead of|in place of|rather than) (?:your )?strength(?: modifier)?,? as if they were finesse weapons\\b",
].join("|"), "i");

/** "If you expend a spell slot on this effect, …": the strike is better only while a spell or an effect lasts. */
const OF_AN_EFFECT = /\bspell slot on this\b/i;

/** The die of an unarmed strike in the sentences of a block, from the one with the known form on. */
function strikeDie ([line, ...rest], {classes, hasEmptyHands, level}) {
	const {die, column} = findForm([line], BETTER_STRIKES).groups;
	const larger = hasEmptyHands ? emptyHandsDie(rest, level) : null;
	const later = laterParagraphs(rest);
	const grown = dieAtLevel(later, level);
	const change = later.length ? null : findForm(rest, [CHANGES_WITH_CLASS])?.groups;
	// The die in the text is then only the one of the first level.
	if (change) return change.column ? columnDie(classes, change.column) : null;
	const [best] = [larger, grown].filter(Boolean).sort((a, b) => averageOf(b) - averageOf(a));
	return best || die || columnDie(classes, column);
}

/** "You can use your Wisdom modifier for Athletics checks", "with this blade": such a sentence is not about the strike. */
const OF_ANOTHER_ROLL = /\bchecks?\b|\bsav(?:e|ing throw)s?\b|\b(?:blade|sword|spell)s?\b/i;
/** "You add your proficiency bonus to the damage dealt", "roll a d6 … and add your proficiency bonus to the damage" */
const WITH_PROFICIENCY = /\badd your proficiency bonus to (?:the|your) damage\b/i;

/** The abilities that the player can use for a strike. `all` are the sentences of the whole feature. */
function abilitiesOfStrike ({column, ability, both}, all) {
	const first = abilityOf(ability || "strength");
	const lines = all.filter(line => !OF_ANOTHER_ROLL.test(line));
	const own = ownAbilityIn(lines);
	if (own && own !== "strength") return [abilityOf(own)];
	const other = column ? null : otherAbilityIn(lines);
	const canUseDexterity = both || (!column && lines.some(line => WITH_DEXTERITY.test(line)));
	return [...new Set([first, ...(canUseDexterity ? ["dex"] : []), ...(other ? [abilityOf(other)] : [])])];
}

/** The place of the sentence with a better strike, and whether its damage counts only under a condition: {at, isLeftOut}, or null. */
function findStrike (lines) {
	const at = lines.findIndex(line => findForm([line], BETTER_STRIKES));
	return at < 0 ? null : {at, isLeftOut: isLimited(wordsBehind(findForm([lines[at]], BETTER_STRIKES)))};
}

/** The better unarmed strike that a block gives for good, or null. */
function readStrike ({lines, above}, all, facts) {
	const {at, isLeftOut} = findStrike(lines) || {isLeftOut: true};
	if (isLeftOut) return null;
	const before = [...above, ...lines.slice(0, at)];
	const isOpen = before.some(line => hasCondition(line) || PICKED_ONCE.test(line)) || timeOf(before, [], "") || lines.some(line => OF_AN_EFFECT.test(line));
	const die = isOpen ? null : strikeDie(lines.slice(at), facts);
	if (!die) return null;
	const form = findForm([lines[at]], BETTER_STRIKES).groups;
	const abilities = abilitiesOfStrike(form, all);
	const reach = longerReach(all);
	return {
		die: fullDie(die),
		...(isOnlyForDamage(abilities[0], all) ? {isForDamage: true} : {}),
		...(lines.some(line => WITH_PROFICIENCY.test(line)) ? {hasProficiency: true} : {}),
		...(reach ? {reach} : {}),
		abilities,
		type: form.type ? lc(form.type) : null,
	};
}

/**
 * Better unarmed strikes: [{die, abilities, type, isForDamage?, hasProficiency?, reach?}]. `abilities` are the ones that the player can use, and `type` is the
 * type of the damage or null. With `isForDamage`, the ability counts only for the damage, and not for the attack roll.
 * With `hasProficiency`, the damage gets the proficiency bonus too.
 * `isArmored`: the character wears armor or a shield. A feature that counts only without armor gives nothing with it.
 * `level` is the level of the character, because a die can grow with it. A feature can have the `level` of its class.
 */
export function betterStrikes (named, classes, {isArmored, hasEmptyHands = false}, level = 1) {
	const counts = state => !state || (state === "unarmored" && !isArmored);
	return named
		.filter(({entries, feature}) => Array.isArray(entries) && counts(feature?.state))
		.flatMap(({entries, level: ofClass = level}) => {
			const blocks = blocksOf("", entries, READING.weapons);
			const all = blocks.flatMap(block => block.lines);
			return blocks.map(block => readStrike(block, all, {classes, hasEmptyHands, level: ofClass}));
		})
		.filter(Boolean);
}

/** The names of the features with a better strike that `betterStrikes` leaves out, because its damage counts only under a condition. */
export function limitedStrikes (named) {
	const isLeftOut = ({lines}) => findStrike(lines)?.isLeftOut;
	return named.filter(({entries}) => Array.isArray(entries) && blocksOf("", entries, READING.weapons).some(isLeftOut)).map(({name}) => name);
}
