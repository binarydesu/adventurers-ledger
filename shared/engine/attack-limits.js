// What makes a value of an attack wrong for the character: the attack belongs to another creature, the weapon is gone, or
// the damage counts only for some targets. The readers of attacks then give no values.

const CREATURE = "(?:companion|familiar|dragon|beast|pet|construct|servant|turret|creature|homunculus)";

/** "Your familiar can attack", "The creature's bite deals": somebody else attacks. */
export const OF_ANOTHER = new RegExp(`\\b(?:your|the) ${CREATURE}(?:'s)? (?:is|has|gains?|can|makes?|deals?)\\b`, "i");

// ---------- Whose weapon it is ----------

/** A spirit or an ally often stands beside an attack of the character, so these words count only for the owner of a weapon. */
const OWNER = `(?:${CREATURE}|spirit|mount|steed|ally|minion|golem)`;
const NOT_OWN = new RegExp([
	// "Your familiar's claws are natural weapons", "Your companion has claws", "Each ally grows claws"
	`^(?:your|the|this|each|an?) ${OWNER}(?:'s [a-z' ]{1,40}?| (?:within [a-z0-9 ]{1,30} )?(?:has|gains?|grows?|makes?|can)\\b)`,
	// "Its hooves are natural weapons", behind "Your steed has hooves."
	"^(?:its|their) [a-z ]{1,20} (?:is|are) (?:a )?natural weapons?\\b",
	// "You no longer have claws", "Previously, your claws were natural weapons", "Your claws are no longer natural weapons"
	"^you no longer (?:have|gain)\\b", "^previously\\b", "\\b(?:is|are) no longer\\b", "\\bwould (?:be|have been) (?:an? )?natural weapons?\\b",
].join("|"), "i");
const OF_CHARACTER = /\byour?\b/i;

/**
 * Whether the character does not have the weapon that the last of these sentences is about. All of them name a weapon.
 * "When it hits with its claws" does not say who has the claws, so the sentence before it counts too.
 */
export function isNotOwn (lines) {
	const at = lines.findLastIndex(line => OF_CHARACTER.test(line));
	return lines.slice(Math.max(0, at)).some(line => NOT_OWN.test(line));
}

// ---------- What stands behind the damage ----------

/** The target of a hit: "the target", "one creature within reach", "any creature it hits", but not "a creature that is prone" */
const TARGET = "(?:(?:the|that|your|an?|each|any|one) )?(?:target|creature|enemy|foe|opponent)s?";
/** More words about a target that say nothing new. */
const OF_EACH_HIT = "(?: (?:(?:that )?(?:you|it|they) hits?|within (?:your |its )?reach|within \\d+ feet(?: of you)?|of your choice|(?:that )?you can see))*";
const ANY_TARGET = `(?:${TARGET}${OF_EACH_HIT}|it|them)(?=[.,;:]|$| (?:and|on|instead|in|with)\\b)`;
/** "increasing to 1d8", "in addition to your Strength modifier", "equal to the damage": these words name no target. */
const NO_TARGET = "(?<!\\b(?:appropriate|equal|according|addition|increas(?:es|ing)|changing|rising|up))";
/**
 * Such a condition is true for each hit, or the player decides: "if using your bite", "if it's empty" about a hand,
 * "provided you make the attack with one of your hands".
 */
const NO_CONDITION = "(?:you|it|they|the attack|the strike) hits?\\b|you (?:choose|want|wish|like)\\b"
	+ "|(?:you are |you're )?using\\b|it's empty\\b|you make the attack with\\b";
const CONDITION = new RegExp([
	// "to plants only", "against undead"
	`${NO_TARGET} (?:to|against) (?!${ANY_TARGET})`,
	// "if it is a fiend", "or 2d12 piercing damage if the target is prone", "but you can't use it unless you are a dragon"
	` (?:(?:if|provided that|provided(?! that)) (?!${NO_CONDITION})|(?:unless|only|(?:as|so) long as)\\b)`,
	" (?:when|while) (?:the|that|your) (?:target|creature)\\b",
].join("|"), "i");
/** "…, and if the target is a creature, it falls": the next part of the sentence has a condition of its own. */
const NEXT_PART = /[;:]|,? and /i;

/** "1d4 bludgeoning damage and 3d6 fire damage", "+ poison damage equal to your level": the first part alone would be too little. */
const MORE_DAMAGE = new RegExp(
	"^,? (?:and|\\+|plus|as well as|(?:together|along) with|in addition to) "
	+ "(?:(?:an? )?(?:extra |additional )?\\d*d\\d|(?:[a-z]+ )?damage equal to\\b)", "i",
);

/** Whether the words behind the damage of an attack say that it counts only for some targets, or that there is more. */
export const isLimited = behind => CONDITION.test(behind.split(NEXT_PART)[0]) || MORE_DAMAGE.test(behind);

/** The words of a sentence behind the match of a pattern. */
export const wordsBehind = match => match.input.slice(match.index + match[0].length);
