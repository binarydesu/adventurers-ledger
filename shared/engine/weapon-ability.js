// Another ability for the attacks with weapons: "When you attack with a magic weapon, you can use your Intelligence modifier,
// instead of Strength or Dexterity, for the attack and damage rolls." Such a sentence counts for each weapon that it names, or
// for one weapon that the player picks ("you can touch one weapon"). The result is a boost in the form of attack-boosts.js:
// {on, words, ability}. A text in another form gives nothing.
import {ABILITY, abilityOf} from "./ability-words.js";
import {allTexts, sentences} from "./feature-text.js";
import {lc} from "../util.js";

const SCORE = "(?:strength|dexterity)";
const USES_MODIFIER = `you (?:can|may) (?:choose to )?(?:use|add) your (${ABILITY}) modifier`;
const REPLACES = `,? (?:instead of|in place of|rather than) (?:using )?(?:your )?${SCORE}(?: or (?:your )?${SCORE})?(?: modifier)?,?`;
const ROLLS = " (?:for|to) (?:the |its |both the )?attack and damage rolls(?: with (?:it|this weapon|that weapon))?";
const ATTACKS = "(?:in addition, |additionally, )?when(?:ever)? you (?:attack|make an attack) (?:with|using) ([a-z' -]{3,70})";
/** The parts of the sentence in order, for a pattern. The groups are the weapon and the ability. */
const SENTENCE = `${ATTACKS}, ${USES_MODIFIER}(?:${REPLACES}${ROLLS}|${ROLLS}${REPLACES})(?:[;,] and [^.]*)?`;
const WHOLE = new RegExp(`^${SENTENCE}\\.?$`, "i");

const PROFICIENT = / (?:that you are proficient with|with which you (?:are proficient|have proficiency))$/;
/** "a weapon", "a magic weapon", "a melee weapon that lacks the heavy property": not a weapon with a name. */
const ANY_WEAPON = /^an? (?:[a-z-]+ ){0,3}weapon\b/;
/** The weapon that a sentence before this one is about. */
const THIS_WEAPON = /^(?:that|this|the|your) (?:(?:bonded|chosen|touched|infused) )?weapon$/;

/** The boost of a sentence for all weapons that it names, or null. The sentence can stand in a list of a state. */
export function weaponAbility (sentence) {
	const [, weapon, ability] = (WHOLE.exec(sentence) || []).map(lc);
	if (!weapon || !ANY_WEAPON.test(weapon)) return null;
	const words = weapon.replace(PROFICIENT, "");
	return {
		on: {words: words.replace(" magic ", " "), isProficient: PROFICIENT.test(weapon), isMagic: / magic /.test(words)},
		words: words.replace(/^an? /, ""),
		ability: abilityOf(ability),
	};
}

/** "touch one weapon", "choose one melee weapon", "a bond with a magic weapon", "between yourself and one melee weapon" */
const PICKS_ONE = /\b(?:touch|choose|with|and) (?:one|an?) (?:(melee|magic) )?weapon\b/;
/** The feature makes a melee weapon, and it can also take a magic weapon that is there. */
const MAKES_MELEE = /\bmelee weapon of your choice\b/;
const NOT_TWO_HANDED = /\b(?:lacks|doesn't have|does not have) the two-handed property\b/;
/** "this benefit extends to every pact weapon you conjure with that feature, no matter the weapon's type" */
const MORE_WITH_FEATURE = /\bif you later gain the ([a-z' ]{3,40}) feature, this benefit extends to every\b/;
const GIVES_PROFICIENCY = /\b(?:you have|you gain|you become|you are) (?:proficiency|proficient) with (?:the|that|this) weapon\b/;

/**
 * The boost for one weapon that the player picks, or null: {ability, canUse, fits}. `canUse`: the text gives the
 * proficiency with this weapon too. `fits({isMelee, isMagic, isTwoHanded}, names)` tells if the weapon can be the one. `names` are the
 * features of the character in lower case.
 */
export function pickedWeaponAbility ({entries}) {
	const lines = allTexts(entries).flatMap(sentences).map(lc);
	const [, , ability] = lines.map(line => WHOLE.exec(line)).find(match => match && THIS_WEAPON.test(match[1])) || [];
	const text = lines.join(" ");
	const picks = PICKS_ONE.exec(text);
	if (!ability || !picks) return null;
	const [, kind] = picks;
	const needsOneHand = NOT_TWO_HANDED.test(text);
	const [, otherFeature] = MORE_WITH_FEATURE.exec(text) || [];
	return {
		ability: abilityOf(ability),
		canUse: GIVES_PROFICIENCY.test(text),
		fits: ({isMelee, isMagic, isTwoHanded}, names) => {
			const isOfKind = !kind || (kind === "melee" ? isMelee : isMagic || (MAKES_MELEE.test(text) && isMelee));
			return isOfKind && (!needsOneHand || !isTwoHanded || names.includes(otherFeature));
		},
	};
}
