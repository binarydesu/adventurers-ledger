// One form for the many ways in which books and homebrew write about an attack. "Your unarmed attacks now do 1d6 magical
// slashing damage on hit." means "Your unarmed strikes deal 1d6 slashing damage on a hit." The modules that read
// weapons of the body and of features then need one pattern for the sentence and not one for each way to write it.
import {DICE, TYPES} from "./damage-words.js";

const DAMAGE_START = `(?=(?:an? )?(?:${DICE}|magical|damage|${TYPES})\\b)`;

/** [what a text says, what it means]. The order counts, because each line gets the text of the one before it. */
const SAME = [
	// "[[/r 1d6]]" is a roll in a text from Foundry.
	[`\\[\\[/(?:r|roll|damage) (${DICE})[^\\]]{0,40}\\]\\]`, "$1"],
	// "your unarmed attacks"
	["\\bunarmed attack(s?)\\b", "unarmed strike$1"],
	// "you may roll"
	["\\byou may (?=(?:roll|use|deal)\\b)", "you can "],
	// "Your claws now deal", "your claws will deal"
	[`\\b(?:now|will|instead) (?=(?:deals?|does|do|inflicts?|uses?)\\b)`, ""],
	[`\\b(?:does|inflicts) ${DAMAGE_START}`, "deals "],
	[`\\b(?:do|inflict) ${DAMAGE_START}`, "deal "],
	["\\bmagical (?=[a-z]+ damage\\b)", ""],
	// "slashing damage (your choice)", "1d6 slashing damage (unless your own die is better)"
	[" \\((?:your choice|you choose|choose|unless)\\b[^)]{0,120}\\)", ""],
	["\\bon hit\\b", "on a hit"],
	// "Your unarmed strikes are considered magical and deal"
	["\\b(?:are|is|counts?) (?:considered |as )?(?:to be )?magical,? and (?=deals?\\b)", ""],
	// "1d6 slashing damage and count as magical for …"
	[",? and (?:are|is|counts?) (?:considered |as )?(?:to be )?magical\\b[^.]*", ""],
	// "instead of the bludgeoning damage normal for an unarmed strike", "rather than its usual damage"
	[
		",? (?:instead of|rather than) (?:the |its |their |your )?"
			+ "(?:(?:normal|usual) (?:1 )?(?:bludgeoning )?damage|(?:1 )?bludgeoning damage(?: normal)?|damage normal)",
		", instead of the normal damage",
	],
	// "in place of normal damage for unarmed strikes"
	[
		"\\bin place of (?:the |your )?(?:normal|usual) (?:bludgeoning )?damage (?:of|for|from) (?:an |your )?unarmed strikes?\\b",
		"in place of the normal damage of your unarmed strike",
	],
	// "You can roll a d4 in place of your unarmed strike or natural weapon damage"
	["\\bin place of your unarmed strike(?: or natural weapon)? damage\\b", "in place of the normal damage of your unarmed strike"],
	// "The damage die for your unarmed strike increases to 1d6"
	[
		`\\bthe damage(?: di(?:e|ce))? (?:for|of) your unarmed strikes? (?:now )?(?:becomes?|is|are|increases? to|changes? to) (?:an? )?(${DICE})`,
		"the damage die of your unarmed strikes becomes a $1",
	],
].map(([words, meaning]) => [new RegExp(words, "gi"), meaning]);

/** "As long as you aren't wearing boots you can use your talons to …": the player knows what the character wears. */
const WEARING = /^as long as you (?:aren't|are not) wearing [a-z ]{1,30}?,? (?=you can\b)/i;

/** Words at the start of a sentence that change nothing: "Additionally, …", "Due to your thick skin, …", "On a hit, your bite deals …" */
const START = /^(?:on a hit,? (?=your [a-z' ]{1,60} deals?\b)|(?:additionally|in addition|also|furthermore|moreover|as a result|finally|(?:due to|thanks to|because of) [^,.]{1,80}), )/i;

/** Two sentences in one */
const TWO_IN_ONE = new RegExp([
	// "It has a reach of 10 feet, and when you hit with it, …"
	",? and (?=(?:if|when|whenever) you hit\\b)",
	// "You can use Dexterity …, and you can roll 1d6 in place of …"
	",? and (?=you (?:can|may) (?:roll|use) (?:an? )?\\d{0,2}d\\d)",
	// "Your horns deal …, while your tail deals …"
	",? (?:while|and) (?=your [a-z' ]{1,60} deals?\\b)",
	// "Your claws deal 1d4 slashing damage, increasing to 1d6 at 5th level"
	`,? (?:and )?(?=increasing to (?:an? )?${DICE}\\b)`,
].join("|"), "i");

/** A sentence in the usual words, as a list, because some of them are two sentences. */
export function plainAttack (sentence) {
	const plain = SAME.reduce((text, [words, meaning]) => text.replace(words, meaning), sentence);
	return plain.replace(START, "").replace(WEARING, "").split(TWO_IN_ONE);
}
