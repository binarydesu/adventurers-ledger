// What makes a value of an attack wrong for the character: the attack belongs to another creature, the weapon is gone, or
// the damage counts only for some targets. The readers of attacks then give no values.

const CREATURE = "(?:companion|familiar|dragon|beast|pet|construct|servant|turret|creature|homunculus)";

/** "Your familiar can attack", "The creature's bite deals": somebody else attacks. */
export const OF_ANOTHER = new RegExp(`\\b(?:your|the) ${CREATURE}(?:'s)? (?:is|has|gains?|can|makes?|deals?)\\b`, "i");

/** "Your familiar's claws are natural weapons", "Your companion has claws": another creature has the weapon of the sentence. */
const WEAPON_OF_ANOTHER = new RegExp(`^(?:your|the|this) ${CREATURE}(?:'s [a-z' ]{1,40}?| (?:has|gains?|grows?|makes?|can)\\b)`, "i");
/** "You no longer have claws", "Previously, your claws were natural weapons" */
const GONE = /^you no longer (?:have|gain)\b|^previously\b/i;

/** Whether the sentences say that the character does not have their weapon. */
export const isNotOwn = lines => lines.some(line => WEAPON_OF_ANOTHER.test(line) || GONE.test(line));

/** The target of every attack: "to the target", "to a creature you hit", but not "to a creature that is prone" */
const ANY_TARGET = "(?:(?:(?:the|that|your|an?|each|any) )?(?:target|creature|enemy|foe|opponent)s?(?: (?:that )?you hit)?|it|them)"
	+ "(?=[.,;:]|$| (?:and|on|instead|in|with)\\b)";
/** Such a condition is true for each hit, or the player decides: "if using your bite", "if it's empty" about a hand */
const NO_CONDITION = "(?:you|it|they|the attack|the strike) hits?\\b|you (?:choose|want|wish|like)\\b|(?:you are |you're )?using\\b|it's empty\\b";
/** "as appropriate to the natural weapon", "you regain hit points equal to the damage": these words name no target. */
const NO_TARGET = "(?<!\\b(?:appropriate|equal|according))";
const LIMIT = new RegExp([
	// "to plants only", "against undead"
	`${NO_TARGET} (?:to|against) (?!${ANY_TARGET})`,
	// "if it is a fiend", "or 2d12 piercing damage if the target is prone", "but you can't use it unless you are a dragon"
	` (?:if (?!${NO_CONDITION})|unless|only)\\b`,
].join("|"), "i");
/** "…, and if the target is a creature, it falls": the next part of the sentence has a condition of its own. */
const NEXT_PART = /[;:]|,? and /i;
/** "1d4 bludgeoning damage and 3d6 fire damage", "+ poison damage equal to your level": the first part alone would be too little. */
const MORE_DAMAGE = /^,? (?:and|\+|plus) (?:(?:an? )?(?:extra |additional )?\d*d\d|(?:[a-z]+ )?damage equal to\b)/i;

/** Whether the words behind the damage of an attack say that it counts only for some targets, or that there is more. */
export const isLimited = behind => LIMIT.test(behind.split(NEXT_PART)[0]) || MORE_DAMAGE.test(behind);

/** The words of a sentence behind the match of a pattern. */
export const wordsBehind = match => match.input.slice(match.index + match[0].length);
