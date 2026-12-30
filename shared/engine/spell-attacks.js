// The spell attacks that a feature gives without a spell: "As a bonus action, you can make a ranged spell attack against a
// creature within 60 feet of you. On a hit, it takes 1d8 radiant damage." The text must have the die, the type and the
// range. Without one of them, it gives nothing.
import {typesOfText} from "./actions.js";
import {ABILITY, abilityOf} from "./ability-words.js";
import {fullDie, laterDice} from "./level-dice.js";
import {isOwnAttack} from "./own-attack.js";
import {DAMAGE_TYPES, lc} from "../util.js";

const MELEE_REACH = 5;
/** The hit stands in the sentence of the attack or in one of the next ones. */
const SENTENCES_TO_HIT = 3;
const ACTION_TYPES = ["bonus", "reaction", "action"];

/** "Make a ranged spell attack" */
export const SPELL_ATTACK = /\bmake (?:an?|one) (?<reach>melee|ranged) spell attack\b/;
/** "within 60 feet of you", "a target you can see within 60 feet", "with a range of 60 feet" */
const RANGE = /\b(?:within|range of) (?<feet>\d{1,3}),? feet\b/;
/** In the sentence behind a melee attack: "It has a reach of 10 feet." Another distance there is about another effect. */
const OWN_REACH = /\b(?:reach|range) of (?<feet>\d{1,3}) feet\b/;
/** The attack comes from another place than the character: "within 10 feet of the vine", "originating from the spirit" */
const FROM_ELSEWHERE = /\bwithin \d{1,3},? feet of (?!you\b|yourself\b)|\boriginating from (?!you\b)|\bspell attack for the\b/;
/** "The range increases to 120 feet": the range of a higher level is then not clear. "When you reach 10th level" is no range. */
const RANGE_GROWS = /(?<!\byou )\b(?:range|reach)\b[^.]*\bincreases?\b/;

const DIE = "(?<die>\\d{0,2}d\\d{1,3})";
const TYPE = `(?<type>${DAMAGE_TYPES.join("|")})`;
const MODIFIER = `(?:\\+|plus) your (?:(?<ability>${ABILITY})(?: ability)?|(?<casting>spellcasting(?: ability)?)) modifier`;
/** More damage behind the known words is not clear: "1d8 fire damage plus 1d8 cold damage", "1d4 fire damage for each level" */
const END = "(?! (?:\\+|plus\\b|and \\d|for each\\b|per\\b|to (?:one|an?) (?:of your |ally\\b)))";
const HIT = [
	// "deals radiant damage equal to 1d8 + your Wisdom modifier"
	`${TYPE} damage equal to ${DIE}(?: ${MODIFIER})?${END}`,
	// "takes 1d8 + your Wisdom modifier radiant damage", "dealing 1d8 radiant damage on a hit"
	`${DIE}(?: ${MODIFIER})? ${TYPE} damage${END}`,
	// "takes 1d8 radiant damage plus your Wisdom modifier"
	`${DIE} ${TYPE} damage ${MODIFIER}`,
].map(damage => new RegExp(`\\b(?:deals?|dealing|takes?|taking) ${damage}`));
/** "At 10th level, you can add your Wisdom modifier to this damage", "The number of damage dice increases by 1 for each point" */
const MORE_LATER = /\badd your [a-z ]{1,40} modifier to (?:this|the) damage\b|\bnumber of (?:damage )?dice\b[^.]*\bincreases? by\b/;
/** "Constitution is your spellcasting ability for it", "using Charisma as your spellcasting ability" */
const CASTING_ABILITY = new RegExp(`\\b(?<ability>${ABILITY}) (?:is|as) (?:your|the) spellcasting ability\\b`);

/** "Make a ranged spell attack with a +2 bonus": the to-hit value would be wrong. */
const OWN_BONUS = /\bspell attack with an? [+-]\d+ (?:bonus|penalty)\b/;

/** The groups of the first form that one of the sentences has, or null. */
const groupsIn = (lines, forms) => lines.flatMap(line => forms.map(form => form.exec(line)?.groups)).find(Boolean) || null;

/** The place of the sentence in which the character itself makes the spell attack, or -1. */
const attackAt = lines => lines.findIndex(line => {
	const match = SPELL_ATTACK.exec(line);
	return match && isOwnAttack(line.slice(0, match.index));
});

/** "a ranged spell attack that you can use with the Attack action", "when you use the attack action, you can make" */
const OF_ATTACK_ACTION = /\b(?:with|use|take|part of) the attack action\b/;
/** "Immediately after you take the Attack action, you can make …", "when you hit with a melee attack": this takes no action of its own. */
const BESIDE_ATTACK = /\b(?:after you (?:take|use) the attack action\b|(?:when|after) you hit\b)[^,]{0,60},/;
/** "As part of the bonus action to start it, you may make …" */
const PART_OF = /\bas (?:a )?part of (?:the|a|this|that|your) (?<name>bonus action|reaction|action)\b/;
/** "Make a melee spell attack against the target": without a distance, the target can be anywhere, such as in an aura. */
const KNOWN_TARGET = /\bspell attack against (?:the|that|each) (?:target|creature)\b/;
/** "When an enemy within 50 feet of you hits an ally, …": this is the distance of the trigger and not the reach of a melee attack. */
const TRIGGER = /\b(?:when|if) [^,]*\bwithin (?<feet>\d{1,3}) feet\b/;
/** "When the blade appears, you can make …" belongs to the action that calls the blade, and not to the one that moves it. */
const APPEARS = /^when [^,]{1,60} appears?,/;
const MOVES = /\bbonus action\b[^.]{0,40}\bmove\b/;

/** How far the attack reaches: {feet, isFromElsewhere}, or null. The sentence before the attack can say it too. */
function rangeOf (lines, at, isRanged) {
	if (lines.some(line => RANGE_GROWS.test(line))) return null;
	const [line, next = "", last = ""] = [lines[at], lines[at + 1], lines[at - 1]];
	const {index} = SPELL_ATTACK.exec(line);
	// "While you are within 5 feet of the wall, make a ranged spell attack against a creature within 50 feet of you"
	const [behind, before] = [line.slice(index), line.slice(0, index)];
	const said = RANGE.exec(behind) || (isRanged ? RANGE : OWN_REACH).exec(next) || RANGE.exec(before) || RANGE.exec(last);
	const isUnknown = isRanged || KNOWN_TARGET.test(line);
	const isTooFar = Number(TRIGGER.exec(before)?.groups.feet) > MELEE_REACH;
	if (!isRanged && !RANGE.test(behind) && isTooFar) return null;
	const feet = Number(said?.groups.feet) || (isUnknown ? 0 : MELEE_REACH);
	const isFromElsewhere = (RANGE.test(behind) ? [behind] : [last, line]).some(text => FROM_ELSEWHERE.test(text));
	return feet ? {feet, isFromElsewhere} : null;
}

/** Whether the attack belongs to another one and takes no action. The list has no place for its values. */
const isBesideAttack = line => BESIDE_ATTACK.test(line) && !typesOfText(line).some(type => ACTION_TYPES.includes(type));

/** The action of the attack: the nearest sentence up to the attack that names one. Without one, it is an action. */
function actionOf (sentences) {
	const attack = sentences.at(-1);
	// "When you use the Attack action, you can use a bonus action to make a melee spell attack" names its own action.
	const own = typesOfText(attack).find(one => one === "bonus" || one === "reaction");
	if (own) return own;
	if (OF_ATTACK_ACTION.test(attack)) return "action";
	const part = PART_OF.exec(attack)?.groups.name;
	if (part) return part === "bonus action" ? "bonus" : part;
	const lines = APPEARS.test(attack) ? sentences.filter(line => !MOVES.test(line)) : sentences;
	const typeOf = line => typesOfText(line).find(one => ACTION_TYPES.includes(one));
	return lines.map(typeOf).filter(Boolean).at(-1) || "action";
}

/**
 * The spell attack in the sentences of a block, or null:
 * {ability, damageAbility, die, type, later, isRanged, isSpell, feet, isFromElsewhere, action, at}.
 * - `ability`: the one that the text names for the attack roll, or null for the one of the class
 * - `damageAbility`: the one that adds to the damage: "spellcasting", or null for none
 * - `later`: the dice of later levels
 * - `isFromElsewhere`: a spirit or an object makes the attack in its place, and `feet` count from there
 * - `at`: the place of the sentence with the attack
 * `above` are the sentences before the block.
 */
export function readSpellAttack (block, above = []) {
	const lines = block.map(lc);
	const at = attackAt(lines);
	if (at < 0) return null;
	const isRanged = SPELL_ATTACK.exec(lines[at]).groups.reach === "ranged";
	const hit = groupsIn(lines.slice(at, at + SENTENCES_TO_HIT), HIT);
	const range = rangeOf(lines, at, isRanged);
	const later = hit && laterDice(lines.slice(at), fullDie(hit.die));
	if (!range || !later || OWN_BONUS.test(lines[at]) || isBesideAttack(lines[at]) || lines.some(line => MORE_LATER.test(line))) return null;
	const ability = groupsIn(lines, [CASTING_ABILITY])?.ability || hit.ability;
	return {
		ability: ability ? abilityOf(ability) : null,
		damageAbility: hit.ability ? abilityOf(hit.ability) : (hit.casting && "spellcasting") || null,
		die: fullDie(hit.die),
		type: hit.type,
		later,
		isRanged,
		isSpell: true,
		...range,
		action: actionOf([...above, ...lines.slice(0, at + 1)]),
		at,
	};
}

const BETTER_DIE = "(?<better>\\d{0,2}d\\d{1,3})";
/** The sentences that give an attack with `die` a better one, with the names of the attacks. */
const upgradeForms = die => [
	// "The 1d8 of the Lantern and the Anvil becomes 2d8"
	`^the ${die} of the (?<names>[a-z' ,]{1,80}) becomes ${BETTER_DIE}\\b`,
	// "The damage die of your Frost Lance increases to 2d6 Cold damage." More words behind it can be a condition.
	`^the damage(?: die)? of (?:the|your) (?<names>[a-z' ,-]{1,80}) (?:increases to|becomes|changes to) (?:an? )?${BETTER_DIE}(?: [a-z]+ damage)?(?:\\.|$)`,
].map(form => new RegExp(form));

/** The die that a later feature gives to the attack with this name. The sentences come from all features of the character. */
export function upgradedDie (name, die, sentences) {
	const isMeant = ({names}) => names.split(/,? and |, /).some(one => one.replace(/^the /, "") === lc(name));
	const upgrades = upgradeForms(die).flatMap(form => sentences.map(line => form.exec(lc(line))?.groups)).filter(Boolean);
	return fullDie(upgrades.find(isMeant)?.better || die);
}
