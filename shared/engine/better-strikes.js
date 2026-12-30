// The features that improve the unarmed strike of the character, such as "Your unarmed strikes deal 1d6 ...". They stand
// only in the text. The module reads sentences of a fixed form and never the name of a feature.
import {ABILITY, abilityOf} from "./ability-words.js";
import {hasCondition, timeOf} from "./attack-time.js";
import {columnDie} from "./class-dice.js";
import {averageOf} from "./damage-text.js";
import {PICK, blocksOf, findForm} from "./feature-blocks.js";
import {dieAtLevel, emptyHandsDie, fullDie, laterParagraphs} from "./level-dice.js";
import {isOnlyForDamage, otherAbilityIn} from "./natural-weapon-forms.js";
import {DAMAGE_TYPES, lc} from "../util.js";

const TYPE = `(?<type>${DAMAGE_TYPES.join("|")})`;

// "When you deal damage with an Unarmed Strike, you can deal Bludgeoning damage equal to a roll of your … die plus …"
const STRIKE_DIE = "(?:(?<die>\\d{1,2}d\\d{1,3})|(?:a roll of |one roll of )?your (?<column>[a-z' ]{1,40}?) die)";
const STRIKE_ABILITY = `your (?<ability>${ABILITY})(?<both> or dexterity)? modifier`;
const STRIKE_TYPE = `(?:${TYPE} )?`;
const WITH_STRIKE = "^(?:if|when(?:ever)?) you (?:deal damage|hit) (?:(?:a|the) (?:target|creature) )?with (?:an|your) unarmed strikes?"
	+ "(?: and deal damage(?: with it)?)?, (?:you (?:can )?deal|you can have the strike deal|the strike deals) ";
/** "…, instead of the normal damage", or the end of the sentence. */
const NOT_NORMAL = "(?:,? instead of (?:the )?(?:strike's )?normal damage\\b|(?=\\.))";
/** What can follow the damage: the end of the sentence, "on a hit", or another effect. */
const STRIKE_END = "(?: on a hit)?(?:\\.|$|,? and |, instead of the normal damage\\b)";
const BETTER_STRIKES = [
	// "When you hit with your unarmed strike, you can deal piercing damage equal to 1d6 + your Strength modifier"
	`${WITH_STRIKE}${STRIKE_TYPE}damage equal to ${STRIKE_DIE} (?:\\+|plus) ${STRIKE_ABILITY}${NOT_NORMAL}`,
	// "When you hit with your unarmed strike, you can deal 1d6 + your Strength modifier piercing damage"
	`${WITH_STRIKE}${STRIKE_DIE} (?:\\+|plus) ${STRIKE_ABILITY} ${STRIKE_TYPE}damage${NOT_NORMAL}`,
	// "Your unarmed strikes deal damage equal to 1d6 + your Strength modifier"
	`^your unarmed strikes? (?:can )?deals? ${STRIKE_TYPE}damage equal to ${STRIKE_DIE} (?:\\+|plus) ${STRIKE_ABILITY}${STRIKE_END}`,
	// "Your unarmed strikes deal 1d4 bludgeoning damage"
	`^your unarmed strikes? (?:can )?deals? (?<die>\\d{1,2}d\\d{1,3})(?: (?:\\+|plus) ${STRIKE_ABILITY})? (?:in |as )?${STRIKE_TYPE}damage${STRIKE_END}`,
	// "Your unarmed strikes deal 1d6 slashing damage + your Strength modifier"
	`^your unarmed strikes? (?:can )?deals? (?<die>\\d{1,2}d\\d{1,3}) ${TYPE} damage (?:\\+|plus) ${STRIKE_ABILITY}${STRIKE_END}`,
	// "Your unarmed strike uses a d4 for damage"
	"^your unarmed strikes? uses? an? (?<die>\\d{0,2}d\\d{1,3}) for damage\\b",
	// "Your damage for an unarmed strike is 1d6 slashing damage"
	`^your damage (?:for|with) (?:an|your) unarmed strikes? is (?<die>\\d{1,2}d\\d{1,3}) ${TYPE} damage\\b`,
	// "The damage die of your unarmed strikes becomes a d6"
	"^the damage die (?:of|for) your unarmed strikes? becomes an? (?<die>\\d{0,2}d\\d{1,3})(?:\\.|$|,? and |, or )",
	// "Your unarmed strikes count as natural weapons and deal 1d6 slashing damage"
	`^your unarmed strikes? (?:counts?|are considered) (?:as )?[a-z' ]{1,60} and deals? (?<die>\\d{1,2}d\\d{1,3}) ${TYPE} damage${STRIKE_END}`,
	// "You can roll a d6 in place of the normal damage of your unarmed strike"
	`^you can (?:roll|use) (?:an? )?(?:(?<die>\\d{0,2}d\\d{1,3})|your (?<column>[a-z' ]{1,40}?) die)`
		+ ` in place of the normal damage (?:of|for) your unarmed strikes?\\b`,
].map(form => new RegExp(form, "i"));

/** "This die changes as you gain monk levels, as shown in the Martial Arts column of the Monk table." */
const CHANGES_WITH_CLASS = /\bdie changes as you gain (?:[a-z]+ )?levels\b(?:, as shown in the (?<column>[a-z' ]{1,40}) column\b)?/i;
const WITH_DEXTERITY = new RegExp([
	// "You can use Dexterity instead of Strength for the attack and damage rolls of your unarmed strikes."
	"\\b(?:use|using) (?:your )?dexterity (?:modifier )?(?:instead of|in place of) (?:your )?strength (?:modifier )?"
		+ "for the attack and damage rolls of your unarmed strikes?\\b",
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
	const larger = hasEmptyHands ? emptyHandsDie(rest) : null;
	const grown = dieAtLevel(laterParagraphs(rest), level);
	const change = grown ? null : findForm(rest, [CHANGES_WITH_CLASS])?.groups;
	// The die in the text is then only the one of the first level.
	if (change) return change.column ? columnDie(classes, change.column) : null;
	const [best] = [larger, grown].filter(Boolean).sort((a, b) => averageOf(b) - averageOf(a));
	return best || die || columnDie(classes, column);
}

/** The better unarmed strike that a block gives for good, or null. */
function readStrike ({lines, above}, facts) {
	const at = lines.findIndex(line => BETTER_STRIKES.some(form => form.test(line)));
	if (at < 0) return null;
	const before = [...above, ...lines.slice(0, at)];
	const isOpen = before.some(line => hasCondition(line) || PICK.test(line)) || timeOf(before, [], "") || lines.some(line => OF_AN_EFFECT.test(line));
	const die = isOpen ? null : strikeDie(lines.slice(at), facts);
	if (!die) return null;
	const {column, ability, both, type} = findForm([lines[at]], BETTER_STRIKES).groups;
	const first = abilityOf(ability || "strength");
	const other = column ? null : otherAbilityIn(lines);
	const canUseDexterity = both || (!column && lines.some(line => WITH_DEXTERITY.test(line)));
	return {
		die: fullDie(die),
		...(isOnlyForDamage(first, lines) ? {isForDamage: true} : {}),
		abilities: [...new Set([first, ...(canUseDexterity ? ["dex"] : []), ...(other ? [abilityOf(other)] : [])])],
		type: type ? lc(type) : null,
	};
}

/**
 * Better unarmed strikes: [{die, abilities, type}]. `abilities` are the ones that the player can use, and `type` is the
 * type of the damage or null. With `isForDamage`, the ability counts only for the damage, and not for the attack roll.
 * `isArmored`: the character wears armor or a shield. A feature that counts only without armor gives nothing with it.
 * `level` is the level of the character, because a die can grow with it.
 */
export function betterStrikes (named, classes, {isArmored, hasEmptyHands = false}, level = 1) {
	const counts = state => !state || (state === "unarmored" && !isArmored);
	return named
		.filter(({entries, feature}) => Array.isArray(entries) && counts(feature?.state))
		.flatMap(({entries}) => blocksOf("", entries))
		.map(block => readStrike(block, {classes, hasEmptyHands, level}))
		.filter(Boolean);
}
