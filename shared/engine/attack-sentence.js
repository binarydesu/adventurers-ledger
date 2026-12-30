// What a sentence says about the attack that the character makes: melee or ranged, an unarmed strike or not, and the words
// for the weapon. attack-weapon.js then finds the attacks that these words mean. The sentence is in lower case.
import {hasProperty} from "./attack-weapon.js";
import {isOwnAttack} from "./own-attack.js";

/** "one", "one additional", "another" */
const COUNT = "(?:an?|another|one|two|three|1|2|3)(?: (?:single|second|reckless|additional|extra|special|bonus|more|final))*";
const KIND = "(?:(?<kind>melee or ranged|ranged or melee|melee|ranged) )?(?:reckless )?";
/** What the character does. The sentence goes on after it, for example with the weapon. */
const FORMS = [
	// "make one unarmed strike"
	`make ${COUNT} (?<strike>unarmed (?:strikes?|attacks?))\\b(?! to (?:shove|grapple))`,
	// "make the special attack twice"
	"make the (?<special>special attack)(?: twice)?\\b",
	// "make an opportunity attack", "make one melee opportunity attack", "make an attack of opportunity"
	`make ${COUNT} (?:melee )?(?<opportunity>opportunity attack|attack of opportunity)\\b`,
	// "make one melee weapon attack", but not "make an attack action"
	`make ${COUNT} ${KIND}(?<ofWeapon>weapon )?attacks?(?: rolls?)?\\b(?! (?:action|or damage))`,
	// "make one bite attack", "make one bite or claw attack", "make one natural weapon attack"
	`make ${COUNT} (?<own>[a-z' -]{1,40}?) attacks?\\b(?! (?:action|or damage))`,
	// "attack with a weapon", "attack once with either your bite or your claws"
	"attack (?=with an? )",
	"(?<=\\b(?:to|can|and) )attack (?:once )?(?=with (?:either|your) )",
	// "use your reaction to attack that creature"
	"(?<=\\bto )attack (?:that|the) (?:triggering )?(?:creature|attacker|target|enemy|foe)\\b",
].map(form => new RegExp(`\\b${form}`, "g"));

/** "make one weapon attack or an unarmed strike", "a weapon attack or bite attack" */
const OR_STRIKE = /^ or (?:an? |one |your )?(?:(?<strike>unarmed strike)|(?<limb>(?!spell\b|ranged\b|melee\b)[a-z]{1,20}) attack)\b/;

/** "use your heavy weapon to make an attack" */
const USE_WEAPON = /\buse (?<words>(?:your|an?) [a-z' -]{1,40}weapon) to $/;

/** "with a weapon", up to the words that say when or whom. */
const PHRASE_END = " (?:as|against|at|on|before|after|immediately|when|if|during|provided|to|for|later|in place) ";
const WITH = new RegExp(`\\b(?:with|using) ((?:(?!${PHRASE_END})[^.,;:()])+)`, "g");
/** What follows "with" or "using" and says nothing about the weapon. */
const NO_WEAPON = /^(?:(?:dis)?advantage|proficiency|(?:its|your|their) movement|(?:a|an|your|this|that|the same) (?:bonus action|reaction)|a [+-]?\d+ )/;
/** "while you are wielding a reach weapon" */
const WIELDED = /\b(?:wielding|holding) (an? [a-z' -]{1,40}?weapon)\b/;
const THE_WEAPON = /^(?:the|that|the same|that same) weapon$/;
/** "at disadvantage unless made with a light weapon" is no condition for the attack. */
const UNLESS = /\bunless\b.*/;
/** "against a creature within your reach", "a creature that enters your reach" */
const IN_REACH = /\b(?:within|enters) your reach\b/;
/** "a different weapon, which must be a melee weapon": the player holds it, so the words after "must be" count. */
const DIFFERENT = /\ba different weapon, which must be (?=an? )/g;

/** The words after "with" or "using" that name the weapon, or null when the sentence names none. */
function weaponWords (rest) {
	for (const [, words] of rest.matchAll(WITH)) {
		if (!NO_WEAPON.test(`${words} `)) return words.trim();
	}
	return null;
}

/** "A hand crossbow", "an impact weapon": more than any weapon. "A melee weapon" or "an attack" says nothing special. */
const NOT_SPECIAL = /\b(?:attack|strike)s?\b|^(?:an?|your) (?:melee |ranged )?weapon\b/;
const isSpecial = words => hasProperty(words) || (/^(?:an?|your) /.test(words || "") && !NOT_SPECIAL.test(words));

/** "When you hit with a light weapon, you can make another attack": the first weapon counts for both, if it is a special one. */
function sameWeapon (before, attack, words) {
	const isNamed = THE_WEAPON.test(words || "");
	const isSame = isNamed || /\banother\b/.test(attack);
	const first = isSame ? weaponWords(before) || (isNamed ? WIELDED.exec(before)?.[1] : null) : null;
	return isSpecial(first) ? first : null;
}

/** The words for the weapon of an attack. "That weapon" is the one from before, if the text says there what it is. */
function wordsOfWeapon (before, attack, after) {
	const words = weaponWords(after) || USE_WEAPON.exec(before)?.groups.words;
	return words && !THE_WEAPON.test(words) ? words : sameWeapon(before, attack, words) || words;
}

/** The strike that the text allows beside a weapon attack: "unarmed strike", the name of a natural weapon, or null. */
function orStrikeIn (after) {
	const {strike, limb} = OR_STRIKE.exec(after)?.groups || {};
	return strike || limb || null;
}

/** The first attack of a sentence that the character makes: {line, kind, strike, ofWeapon, orStrike, special, words}, or null. */
export function attackIn (sentence) {
	const line = sentence.replace(DIFFERENT, "");
	for (const form of FORMS) {
		const match = [...line.matchAll(form)].find(({index}) => isOwnAttack(line.slice(0, index)));
		if (!match) continue;
		const {kind, strike, own, opportunity, ofWeapon, special} = match.groups || {};
		const [before, after] = [line.slice(0, match.index), line.slice(match.index + match[0].length).replace(UNLESS, "")];
		return {
			line,
			kind: kind || (opportunity || IN_REACH.test(after) ? "melee" : null),
			strike: Boolean(strike),
			ofWeapon: Boolean(ofWeapon),
			orStrike: ofWeapon ? orStrikeIn(after) : null,
			special: Boolean(special),
			words: own ? `your ${own}` : wordsOfWeapon(before, match[0], after),
		};
	}
	return null;
}
