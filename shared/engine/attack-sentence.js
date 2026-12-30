// What a sentence says about the attack that the character makes: melee or ranged, an unarmed strike or not, and the words
// for the weapon. attack-weapon.js then finds the attacks that these words mean. The sentence is in lower case.
import {hasProperty} from "./attack-weapon.js";
import {isOwnAttack} from "./own-attack.js";

/** "one", "one additional", "another" */
const COUNT = "(?:an?|another|one|two|three|1|2|3)(?: (?:single|second|additional|extra|special|bonus|more|final))*";
const KIND = "(?:(?<kind>melee or ranged|ranged or melee|melee|ranged) )?";
/** What the character does. The sentence goes on after it, for example with the weapon. */
const FORMS = [
	// "make one unarmed strike"
	`make ${COUNT} (?<strike>unarmed (?:strikes?|attacks?))\\b(?! to (?:shove|grapple))`,
	// "make the special attack twice"
	"make the (?<special>special attack)(?: twice)?\\b",
	// "make an opportunity attack", "make one melee opportunity attack"
	`make ${COUNT} (?:melee )?(?<opportunity>opportunity attack)\\b`,
	// "make one melee weapon attack", but not "make an attack action"
	`make ${COUNT} ${KIND}(?:weapon )?attacks?(?: rolls?)?\\b(?! (?:action|or damage))`,
	// "make one bite attack", "make one bite or claw attack", "make one natural weapon attack"
	`make ${COUNT} (?<own>[a-z' -]{1,40}?) attacks?\\b(?! (?:action|or damage))`,
	// "attack with a weapon", "attack once with either your bite or your claws"
	"attack (?=with an? )",
	"(?<=\\b(?:to|can|and) )attack (?:once )?(?=with (?:either|your) )",
	// "use your reaction to attack that creature"
	"(?<=\\bto )attack (?:that|the) (?:triggering )?(?:creature|attacker|target|enemy|foe)\\b",
].map(form => new RegExp(`\\b${form}`, "g"));

/** "with a weapon", up to the words that say when or whom. */
const PHRASE_END = " (?:as|against|at|on|before|after|immediately|when|if|during|provided|to|for|later|in place) ";
const WITH = new RegExp(`\\b(?:with|using) ((?:(?!${PHRASE_END})[^.,;:()])+)`, "g");
/** What follows "with" or "using" and says nothing about the weapon. */
const NO_WEAPON = /^(?:(?:dis)?advantage|proficiency|(?:its|your|their) movement|(?:a|an|your|this|that|the same) (?:bonus action|reaction)|a [+-]?\d+ )/;
/** "a different weapon, which must be a melee weapon": the player holds it, so the words after "must be" count. */
const DIFFERENT = /\ba different weapon, which must be (?=an? )/g;

/** The words after "with" or "using" that name the weapon, or null when the sentence names none. */
function weaponWords (rest) {
	for (const [, words] of rest.matchAll(WITH)) {
		if (!NO_WEAPON.test(`${words} `)) return words.trim();
	}
	return null;
}

/** "When you hit with a light weapon, you can make another attack": the property of the first weapon counts for both. */
function sameProperty (before, attack) {
	const words = /\banother\b/.test(attack) ? weaponWords(before) : null;
	return hasProperty(words) ? words : null;
}

/** The words for the weapon of an attack. "The weapon" is the one from before, if the text says there what it is. */
function wordsOfWeapon (before, attack, after) {
	const words = weaponWords(after);
	return words && words !== "the weapon" ? words : sameProperty(before, attack) || words;
}

/** The first attack of a sentence that the character makes: {line, kind, strike, special, words}, or null. */
export function attackIn (sentence) {
	const line = sentence.replace(DIFFERENT, "");
	for (const form of FORMS) {
		const match = [...line.matchAll(form)].find(({index}) => isOwnAttack(line.slice(0, index)));
		if (!match) continue;
		const {kind, strike, own, opportunity, special} = match.groups || {};
		const [before, after] = [line.slice(0, match.index), line.slice(match.index + match[0].length)];
		return {
			line,
			kind: opportunity ? "melee" : kind || null,
			strike: Boolean(strike),
			special: Boolean(special),
			words: own ? `your ${own}` : wordsOfWeapon(before, match[0], after),
		};
	}
	return null;
}
