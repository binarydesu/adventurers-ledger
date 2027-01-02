// What the player switches on for some attacks only: a lower attack roll for more damage ("take a -5 penalty to the attack
// roll. If the attack hits, you add +10 to the attack's damage"), and a weapon that a feature makes better for a time. A
// boost is {on, words, attack, damage, ability, canUse, die, dice, type, isEnhancement}: `on` says which attacks have it, in the form of
// `allowedAttacks`, or as {id} for one weapon. `words` are the ones of the text. `attack` and `damage` are functions of
// {mod, pb}. `ability` is one that a weapon can use instead of its own, see weapon-ability.js, and `canUse` gives the
// proficiency with the weapon. A spell can also give `dice` with their `type`, and `die`, another die for the weapon, as a
// function of {totalLevel}, see SPELL_EFFECTS in curated.js. `isEnhancement`: a weapon has only the best bonus of this kind.
// A text in another form gives nothing.
import {ABILITY, abilityOf} from "./ability-words.js";
import {allowedAttacks} from "./attack-weapon.js";
import {allTexts, sentences} from "./feature-text.js";
import {lc} from "../util.js";

/** "a melee attack with a heavy weapon that you are proficient with", "an unarmed strike", "an attack with an unarmed strike" */
const ATTACK = "(?<what>an? (?:(?<kind>melee|ranged) )?(?:weapon )?attack with (?<weapon>an? [a-z' -]{3,70}?)|an? (?:attack with an )?unarmed strike)";
const PENALTY = "(?:choose to )?take an? (?:-(?<penalty>\\d+) )?penalty (?:to|on) the attack roll(?<ofBonus> equal to your proficiency bonus)?";
const LOWER_ROLL = new RegExp(`\\b(?:before|when(?:ever)?) (?:you make |making )${ATTACK}(?: on your turn| using [a-z ]{3,30})?, you can ${PENALTY}\\.$`);
const TIMES = "(?:twice|double|two times) your proficiency bonus";
const MORE_DAMAGE = [
	/^if the (?:attack|strike) hits, you add \+(?<damage>\d+) to the (?:attack|strike)'s damage(?: roll)?\.$/,
	new RegExp(`^if the attack hits, you add ${TIMES} to the attack's damage(?: roll)?\\.$`),
	new RegExp(`^if the attack hits, you add a bonus to the attack's damage equal to ${TIMES}\\.$`),
];
const PROFICIENT = /\bproficient\b/;

/** The attacks that the words mean: {kind, strike, words, isProficient}. */
function attacksOf ({what, kind, weapon}) {
	const isStrike = !weapon || /^an unarmed strike$/.test(weapon);
	const words = weapon?.replace(" with which you are proficient", " that you are proficient with");
	return {kind: kind || null, strike: isStrike, words: isStrike ? null : words, isProficient: PROFICIENT.test(what)};
}

/** The boost of two sentences, or null. */
function tradeOf (first, second) {
	const {penalty, ofBonus, ...words} = LOWER_ROLL.exec(first)?.groups || {};
	const more = MORE_DAMAGE.map(form => form.exec(second)).find(Boolean);
	if (!more || !(penalty || ofBonus)) return null;
	const damage = Number(more.groups?.damage) || 0;
	return {
		on: attacksOf(words),
		words: words.what.replace(/ (?:that you are proficient with|with which you are proficient)$/, "").replace(/^an? /, ""),
		attack: ofBonus ? ({pb}) => 0 - pb : () => 0 - Number(penalty),
		damage: damage ? () => damage : ({pb}) => 2 * pb,
	};
}

const linesOf = entries => allTexts(entries).map(text => sentences(text.replace(/[−–]/g, "-")).map(lc));

/** The lower attack roll for more damage that a feature offers, as a boost, or null. */
export function attackTrade ({entries}) {
	for (const lines of linesOf(entries)) {
		for (const [i, line] of lines.entries()) {
			const trade = tradeOf(line, lines[i + 1] || "");
			if (trade) return trade;
		}
	}
	return null;
}

/** "imbue one weapon that you are holding" */
const ONE_WEAPON = /\bimbue one (?<kind>melee )?weapon (?:that )?you are holding\b/;
const ADDS_ABILITY = new RegExp(`\\byou add your (?<ability>${ABILITY}) modifier to attack rolls (?:you make|made) with that weapon`
	+ " \\((?:with a )?minimum bonus of \\+1\\)");

/** A bonus to the attack rolls with one weapon in the hand: {isMelee, attack}, or null. */
export function imbuedWeapon ({entries}) {
	for (const lines of linesOf(entries)) {
		const weapon = lines.map(line => ONE_WEAPON.exec(line)).find(Boolean);
		const adds = lines.map(line => ADDS_ABILITY.exec(line)).find(Boolean);
		if (!weapon || !adds) continue;
		const ability = abilityOf(adds.groups.ability);
		return {isMelee: Boolean(weapon.groups.kind), attack: ({mod}) => Math.max(1, mod[ability])};
	}
	return null;
}

/** Whether an attack has what the boost asks for, besides the words for the weapon. */
const hasNeeds = ({isProficient, isMagic}, facts) => attack => (!isProficient || attack.proficient) && (!isMagic || facts.isMagic(attack));

/** A boost with the numbers of a character. */
const withNumbers = ({attack, damage, die, dice, type, ability = null, canUse = false}, given) => ({
	attack: attack?.(given) || 0,
	damage: damage?.(given) || 0,
	ability,
	canUse,
	...(dice ? {dice, type: type || ""} : {}),
	...(die ? {die: die(given)} : {}),
});

/** Whether the other boost is a better bonus for the same weapon. */
function isBetter (other, boost, given) {
	if (!other.isEnhancement || other === boost || other.on.id !== boost.on.id) return false;
	const sumOf = ({attack, damage}) => (attack?.(given) || 0) + (damage?.(given) || 0);
	return sumOf(other) > sumOf(boost);
}

/** The attacks of `on`: one weapon, the attacks with these names, or the ones that the words mean. */
function attacksWith (on, facts) {
	if (on.id) return facts.known.filter(({id}) => id === on.id);
	return on.names ? facts.known.filter(({name}) => on.names.includes(lc(name))) : allowedAttacks({line: "", ...on}, facts);
}

/**
 * Which attacks have which boosts: id -> [{name, attack, damage, ability, canUse, dice?, type?, die?}] with numbers. `effects` are
 * the ones of featureEffects, and `facts` are the ones of `attackFacts` with the rows without a boost.
 */
export function boostsOf (effects, facts, given) {
	const found = new Map();
	const inHand = effects.filter(({rule}) => rule.attackBoost).map(({rule: {attackBoost: boost}, named: {name}}) => ({boost, name}));
	const isBest = ({boost}) => !boost.isEnhancement || !inHand.some(other => isBetter(other.boost, boost, given));
	for (const {boost, name} of inHand.filter(isBest)) {
		const {on} = boost;
		const fitting = attacksWith(on, facts);
		for (const {id} of fitting.filter(hasNeeds(on, facts))) {
			found.set(id, [...(found.get(id) || []), {name, ...withNumbers(boost, given)}]);
		}
	}
	return found;
}
