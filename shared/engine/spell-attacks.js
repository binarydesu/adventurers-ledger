// The spell attacks that a feature gives without a spell: "As a bonus action, you can make a ranged spell attack against a
// creature within 60 feet of you. On a hit, it takes 1d8 radiant damage." The text must have the die, the type and the
// range. Without one of them, it gives nothing.
import {ABILITY, abilityOf, fullDie, laterDice} from "./natural-weapon-forms.js";
import {isOwnAttack} from "./own-attack.js";
import {DAMAGE_TYPES, lc} from "../util.js";

const MELEE_REACH = 5;
/** The hit stands in the sentence of the attack or in one of the next ones. */
const SENTENCES_TO_HIT = 3;

const SPELL_ATTACK = /\bmake (?:an?|one) (?<reach>melee|ranged) spell attack\b/;
const RANGE = [
	// "a creature within 60 feet of you", "a target you can see within 60 feet." An attack from another place is not clear.
	/\bwithin (?<feet>\d{1,3}) feet(?! of (?!you\b|yourself\b))/,
	// "with a range of 60 feet"
	/\brange of (?<feet>\d{1,3}) feet\b/,
];

const DIE = "(?<die>\\d{0,2}d\\d{1,3})";
const TYPE = `(?<type>${DAMAGE_TYPES.join("|")})`;
const MODIFIER = `(?:\\+|plus) your (?:(?<ability>${ABILITY})|(?<casting>spellcasting(?: ability)?)) modifier`;
/** More damage behind the known words is not clear: "1d8 fire damage plus 1d8 cold damage" */
const END = "(?! (?:\\+|plus|and \\d)\\b)";
const HIT = [
	// "deals radiant damage equal to 1d8 + your Wisdom modifier"
	`${TYPE} damage equal to ${DIE}(?: ${MODIFIER})?${END}`,
	// "takes 1d8 + your Wisdom modifier radiant damage", "dealing 1d8 radiant damage on a hit"
	`${DIE}(?: ${MODIFIER})? ${TYPE} damage${END}`,
	// "takes 1d8 radiant damage plus your Wisdom modifier"
	`${DIE} ${TYPE} damage ${MODIFIER}`,
].map(damage => new RegExp(`\\b(?:deals?|dealing|takes?|taking) ${damage}`));
/** "Constitution is your spellcasting ability for it", "using Charisma as your spellcasting ability" */
const CASTING_ABILITY = new RegExp(`\\b(?<ability>${ABILITY}) (?:is|as) (?:your|the) spellcasting ability\\b`);

/** The groups of the first form that one of the sentences has, or null. */
const groupsIn = (lines, forms) => lines.flatMap(line => forms.map(form => form.exec(line)?.groups)).find(Boolean) || null;

/** The place of the sentence in which the character itself makes the spell attack, or -1. */
const attackAt = lines => lines.findIndex(line => {
	const match = SPELL_ATTACK.exec(line);
	return match && isOwnAttack(line.slice(0, match.index));
});

/**
 * The spell attack in the sentences of a block, or null: {ability, damageAbility, die, type, later, isRanged, isSpell, feet, at}.
 * - `ability`: the one that the text names for the attack roll, or null for the one of the class
 * - `damageAbility`: the one that adds to the damage: "spellcasting", or null for none
 * - `later`: the dice of later levels
 * - `at`: the place of the sentence with the attack
 */
export function readSpellAttack (block) {
	const lines = block.map(lc);
	const at = attackAt(lines);
	if (at < 0) return null;
	const about = lines.slice(at, at + SENTENCES_TO_HIT);
	const hit = groupsIn(about, HIT);
	const isRanged = SPELL_ATTACK.exec(lines[at]).groups.reach === "ranged";
	const feet = Number(groupsIn(about, RANGE)?.feet) || (isRanged ? 0 : MELEE_REACH);
	const later = hit && laterDice(lines.slice(at), fullDie(hit.die));
	if (!hit || !feet || !later) return null;
	const ability = groupsIn(lines, [CASTING_ABILITY])?.ability || hit.ability;
	return {
		ability: ability ? abilityOf(ability) : null,
		damageAbility: hit.ability ? abilityOf(hit.ability) : (hit.casting && "spellcasting") || null,
		die: fullDie(hit.die),
		type: hit.type,
		later,
		isRanged,
		isSpell: true,
		feet,
		at,
	};
}

/**
 * The die that a later feature gives to the attack with this name: "The 1d8 of the Archer and the Chalice becomes 2d8." The
 * sentences come from all features that the character has.
 */
export function upgradedDie (name, die, sentences) {
	const form = new RegExp(`^the ${die} of the (?<names>[a-z' ,]{1,80}) becomes (?<better>\\d{1,2}d\\d{1,3})\\b`);
	const isMeant = ({names}) => names.split(/,? and |, /).some(one => one.replace(/^the /, "") === lc(name));
	const upgrades = sentences.map(line => form.exec(lc(line))?.groups).filter(Boolean);
	return upgrades.find(isMeant)?.better || die;
}
