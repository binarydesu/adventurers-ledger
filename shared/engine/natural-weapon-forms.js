// The words with which the books and homebrew describe a natural weapon. natural-weapons.js walks through the texts, and
// this module knows the sentences: what a hit deals, what the weapon is called, and which ability it uses.
import {ABILITY, abilityOf} from "./ability-words.js";
import {DICE, DIE as PLAIN_DIE, TYPES} from "./damage-words.js";

export const WORDS = "[a-z' ]{1,60}?";
/** "1d6 points of damage" */
const DIE = `${PLAIN_DIE}(?: points of)?`;
/** "Bludgeoning, piercing, or slashing damage (your choice)" is bludgeoning in the row. */
const TYPE = `(?<type>${TYPES})(?:(?:, or |, | or )(?:${TYPES}))*`;
const MODIFIER = `(?:\\+|plus) (?:your )?(?<ability>${ABILITY})(?: modifier)?(?: or (?:your )?(?<other>${ABILITY}))?(?: modifier)?\\b(?! modifier\\b)`;
/** "plus 1d6 fire damage". A second part in other words is not clear, and then the first part would be too little. */
// "Elemental" stands for the type that the player chose elsewhere.
const SECOND_DAMAGE = `(?: (?:\\+|plus|and) (?:an (?:extra|additional) )?(?<extraDie>${DICE}) (?<extraType>${TYPES}|elemental) damage\\b)?`
	+ "(?! (?:\\+|plus|and) (?:an (?:extra|additional) )?\\d)";
/** "Piercing damage equal to 1d6 + your Strength modifier", and the other orders of these words. */
const DAMAGE = [
	`${TYPE} damage equal to ${DIE} ${MODIFIER}${SECOND_DAMAGE}`,
	// "1 + your Strength modifier": the strike keeps its own damage.
	`${TYPE} damage equal to 1 ${MODIFIER}${SECOND_DAMAGE}`,
	// "1d6 + Strength modifier points of slashing damage"
	`${DIE} ${MODIFIER} (?:(?:as|in|points of) )?${TYPE} damage\\b${SECOND_DAMAGE}`,
	`damage equal to ${DIE} ${MODIFIER} as ${TYPE} damage\\b${SECOND_DAMAGE}`,
	// Without a modifier the rules for attacks add Strength. Poison and the like would be more damage, and no weapon.
	`${DIE} (?<type>bludgeoning|piercing|slashing)(?:(?:, or |, | or )(?:bludgeoning|piercing|slashing))* damage\\b`
		+ `(?: ${MODIFIER})?(?! (?:\\+|plus) (?:your|that|its)\\b)${SECOND_DAMAGE}`,
	// "1 piercing damage plus 1d4 psychic damage": the strike keeps its own damage.
	`1 ${TYPE} damage plus (?<extraDie>${DICE}) (?<extraType>${TYPES}) damage\\b`,
	// Without a type it is the one of an unarmed strike.
	`damage equal to ${DIE} ${MODIFIER}(?! (?:as|\\+|plus) )`,
	`${DIE} ${MODIFIER} damage\\b`,
];
const DEALS = `(?:${[
	"you (?:can )?(?:deal|inflict)", "you can have the strike deal", "(?:the|this) (?:unarmed )?(?:strike|attack) deals?",
	`(?:your ${WORDS}|it|they|these natural weapons) deals?`, "the target takes",
].join("|")})`;
/** What stands before the damage of a hit. The comments have an example for each form. */
const HITS = [
	// "If you hit with your claws, you deal"
	`(?:if|when|whenever) you hit (?:(?:a|the) (?:target|creature) )?with (?<weapon>${WORDS}),? ${DEALS}`,
	// "If you hit, the target takes"
	`(?:if|when|whenever) (?:you|it|they|the (?:strike|attack)) hits?, ${DEALS}`,
	// "On a hit with your claws, you deal"
	`on a hit(?: with (?<weapon>${WORDS}))?,? ${DEALS}`,
];
/** What stands before the damage of an unarmed strike. */
const STARTS_OF_HIT = [
	...HITS,
	// "When you make an unarmed strike with your claws, you deal"
	`when(?:ever)? you (?:do|do so|make an unarmed strike(?: (?:using|with) (?<weapon>${WORDS}))?), ${DEALS}`,
	// "When you use your bite attack to make an unarmed strike, you deal"
	`when(?:ever)? you use (?<weapon>your ${WORDS}) to make an unarmed strike, ${DEALS}`,
	// "When you deal damage with your claws, you can deal"
	`when(?:ever)? you (?:use your unarmed strike (?:and|to) )?deal damage(?: with (?<weapon>${WORDS}))?, ${DEALS}`,
	// "You can use your claws to make unarmed strikes, which deal"
	`(?:you|your|each)\\b[^.]{1,160}\\bunarmed strikes?(?: with (?<weapon>${WORDS})| to ${WORDS})?,? (?:which deals?|that deals?|dealing)`,
	// "Your unarmed strikes with your claws deal"
	`your (?:[a-z']+ )?unarmed strikes?(?: made)?(?: with (?<weapon>${WORDS}))? (?:can )?deals?`,
	// "Your unarmed strikes while you are in your wolf form deal", "This unarmed strike deals"
	"(?:your unarmed strikes? while [^.,]{1,60}|this unarmed strike) deals?",
	// "Unarmed strikes made with your claws deal"
	`unarmed strikes? (?:made )?with (?<weapon>your ${WORDS}) deals?`,
];

/** What a hit with an unarmed strike deals. */
export const STRIKES = [
	...STARTS_OF_HIT.flatMap(start => DAMAGE.map(damage => `^${start} ${damage}`)),
	`^your unarmed strikes? with (?<weapon>your ${WORDS}) uses? an? ${DIE} (?:as|for) (?:its|their|the) damage die,?`
		+ ` and (?:it |they )?deals? ${TYPE} damage\\b`,
	// "Your teeth, which deal 1d6 + your Strength modifier piercing damage"
	...DAMAGE.map(damage => `^you can use [^.]{1,80} rolls of (?<weapon>your ${WORDS}), which deals? ${damage}`),
	// "You can roll 1d6 in place of the normal damage of your Unarmed Strike"
	`^you can (?:roll|use) (?:an? )?${DIE} in place of the normal damage of your unarmed strikes?\\b`,
	`^your unarmed strikes? uses? an? ${DIE} for damage\\b`,
	// "You deal piercing damage equal to 1d4 plus your Constitution modifier instead of the normal damage of an Unarmed Strike"
	...DAMAGE.map(damage => `^you (?:can )?deal ${damage},? instead of the (?:normal|bludgeoning) damage\\b`),
	`^you are proficient with your unarmed strikes, which deal ${DIE} ${TYPE} damage on a hit\\.$`,
].map(form => new RegExp(form, "i"));
/** "Your unarmed strikes deal 1d6 ..." without a word about a weapon is a better unarmed strike: feature-weapons.js reads it. */
const BETTER = /^your (?:[a-z']+ )?unarmed (?:strikes?|attacks?)\b|\bnormal damage of your unarmed strikes?\b/i;
export const IS_STRIKE = /\bunarmed (?:strikes?|attacks?)\b/i;
/** "This attack is not an Unarmed Strike.", "It is not a weapon or an Unarmed Strike." */
export const IS_NO_STRIKE = /\bnot (?:a weapon or )?an unarmed strike\b/i;

export const BODY_PART = "(?:bite|claws?|fangs?|horns?|gore|hoof|hooves|tail|talons?|slam|sting|stinger|tusks?|beak|tentacle)";
/** "You gain a bite attack", "you can make a claw attack", "a natural bite attack": the text calls the weapon an attack. */
export const NAMED_ATTACK = new RegExp(
	`\\byou (?:gain|have|possess|can make) an? (?:natural |melee )?(?<weapon>${BODY_PART}) attack\\b|\\bnatural (?<natural>${BODY_PART}) attack\\b`, "i",
);

/** A weapon that is no unarmed strike: "a natural weapon", "a Bite attack that you may use in place of any weapon attack" */
export const IS_WEAPON = new RegExp([
	"(?<!\\bits )\\bnatural (?:melee )?weapons?\\b",
	"\\byour hands (?:transform|turn|change) into (?:claws|talons) that deal\\b",
	"\\battack that you (?:may|can) use in place of any weapon attack\\b",
].join("|"), "i");
const FOR_ROLLS = "for (?:(?:the|their|your|its) )?attack and damage rolls";
/** The weapon always uses this ability. */
const OWN_ABILITY = [
	// "You add your Constitution modifier, instead of your Strength modifier, to the attack and damage rolls"
	`\\byou add your (?<ability>${ABILITY}) modifier(?:, instead of your strength modifier,)? to the attack and damage rolls\\b`,
	// "You use your Constitution modifier, in place of Strength, for the attack and damage rolls"
	`\\byou use your (?<ability>${ABILITY})(?: modifier)?,? (?:instead of|in place of|rather than) (?:your )?strength(?: modifier)?,? ${FOR_ROLLS}`,
	// "that deal 1d6 slashing damage and use your Dexterity for their attack and damage rolls"
	`\\band use (?:your )?(?<ability>${ABILITY})(?: modifier)? ${FOR_ROLLS}`,
].map(form => new RegExp(form, "i"));
const REACH = "a reach of (?<reach>\\d{1,2}) feet";
const WEAPON = `(?:(?<weapon>your ${WORDS})|it|they|th(?:is|ese) (?:(?:manifested )?attacks?|natural weapons?))`;
export const WEAPON_DAMAGE = [
	// "Your hands transform into claws that deal"
	...DAMAGE.map(damage => `^your hands (?:transform|turn|change) into (?<weapon>claws|talons) that deal ${damage}`),
	// "Your claws deal", "This attack has a reach of 10 feet and deals"
	...DAMAGE.map(damage => `^${WEAPON}(?: has ${REACH} and)? (?:can )?deals? ${damage}`),
	// "When making a melee attack with your beak, you have a reach of 5 feet and deal"
	...DAMAGE.map(damage => `^when making a melee attack with (?<weapon>your ${WORDS}), you have ${REACH} and deal ${damage}`),
	// "They are natural weapons with the light property that deal", "a natural weapon, dealing", "natural weapons and deal"
	...DAMAGE.map(damage => `(?<!\\bits )\\bnatural (?:melee )?weapons?\\b[^.,]{0,80}(?:,? (?:that|which|and|and that|and which)|,)? deal(?:s|ing)? ${damage}`),
	// "You gain a bite attack that deals", "As a bonus action, you can make a bite attack that deals"
	...DAMAGE.map(damage => "^(?:as a bonus action, )?you (?:gain|have|possess|can make) an? (?:natural |melee )?"
		+ `(?<weapon>${BODY_PART}) attack,? (?:that|which) deals ${damage}`),
	// "If you hit with it, you deal", "On a hit, it deals"
	...HITS.flatMap(start => DAMAGE.map(damage => `^${start} ${damage}`)),
].map(form => new RegExp(form, "i"));

/** The ability that the weapon always uses, or undefined. */
export const ownAbilityIn = lines => lines.flatMap(line => OWN_ABILITY.map(form => form.exec(line)?.groups.ability)).find(Boolean);
const NOT_STRENGTH = "(?:instead of|in place of) (?:your )?strength(?: or dexterity)?(?: modifier)?";
/** The character can use this ability in place of Strength. */
const OTHER_ABILITY = [
	// "You can use your Wisdom modifier, instead of Strength, for the attack and damage rolls with your claws."
	`\\bcan use (?:your )?(?<other>${ABILITY})(?: modifier)?,? ${NOT_STRENGTH}`,
	// "You can use your Charisma modifier for the attack and damage rolls"
	`\\bcan use (?:your )?(?<other>${ABILITY})(?: modifier)? ${FOR_ROLLS}`,
	// "You may add your Charisma modifier instead of your Strength modifier to attack and damage rolls"
	`\\b(?:can|may) add your (?<other>${ABILITY}) modifier,? ${NOT_STRENGTH},? to (?:the )?attack and damage rolls`,
].map(form => new RegExp(form, "i"));
/** The ability that the sentences allow in place of Strength, or undefined. */
export const otherAbilityIn = lines => lines.flatMap(line => OTHER_ABILITY.map(form => form.exec(line)?.groups.other)).find(Boolean);
/** The text says which ability the attack roll uses: "to the attack and damage rolls", "Charisma instead of Strength for the attack" */
const ABOUT_ATTACK_ROLL = /\battack(?: and damage)? rolls?\b|\bfor the attack\b/i;
/** Whether the ability counts only for the damage. The attack roll of a strike uses Strength when the text says nothing. */
export function isOnlyForDamage (ability, lines) {
	return !["str", "dex"].includes(ability) && !lines.some(line => ABOUT_ATTACK_ROLL.test(line) && new RegExp(ABILITY, "i").test(line));
}
/** "You can use Strength or Dexterity for the attack and damage rolls." */
const WITH_DEXTERITY = /\bstrength or (?:your )?dexterity\b|\bdexterity (?:modifier )?(?:instead of|in place of|rather than) (?:your )?strength\b|\bfinesse\b/i;
/** A trait with this name says nothing about its weapon, so the name comes from the text. */
export const PLAIN_NAME = /^natural (?:melee )?(?:weapon|attack|weaponry)s?$/i;
const NOUN = [
	// "Your hands transform into claws"
	/^your hands (?:transform|turn|change) into (?<weapon>claws|talons)\b/i,
	// "When you hit with your claws, ..."
	new RegExp(`\\bhit with (?:an unarmed strike using )?your (?<weapon>${WORDS}), `, "i"),
	// "Your claws are natural weapons"
	new RegExp(`^your (?<weapon>${WORDS}) (?:is|are) (?:an? )?(?:[a-z]+ )?natural (?:melee )?weapons?\\b`, "i"),
	// "You can use your claws to make unarmed strikes"
	new RegExp(`\\buse your (?<weapon>${WORDS}) to make (?:an )?unarmed strikes?\\b`, "i"),
];

const TYPE_BESIDE = [
	// "The damage type is slashing or piercing, as you choose", "This damage can be piercing or slashing damage"
	"\\b(?:damage type|type of damage|this damage)\\b[^.]*?",
	// "Choose whether the damage is piercing or slashing"
	"\\bwhether the damage is ",
	// "Your claws deal slashing damage"
	`^your ${WORDS} deals? `,
].map(start => new RegExp(`${start}\\b(?<type>${TYPES})\\b`, "i"));
/** The damage type in another sentence. Without one, it is the type of an unarmed strike. */
export const typeBeside = lines => lines.flatMap(line => TYPE_BESIDE.map(form => form.exec(line)?.groups.type)).find(Boolean) || "bludgeoning";

/** "You can use your bonus action to make an unarmed strike" names no weapon. */
const IS_ACTION = /\b(?:action|reaction)$/i;
/** "constrict attack" is "Constrict". Null for words that name two weapons. */
export function weaponName (words) {
	const name = String(words || "").replace(/ (?:while|becomes?) .*$| attacks?$| as (?:an? )?natural (?:melee )?weapons?$/i, "").trim();
	return name && !IS_STRIKE.test(name) && !IS_ACTION.test(name) && !/ (?:and|or) /i.test(name) ? name.charAt(0).toUpperCase() + name.slice(1) : null;
}

/** The name of the weapon in the text, or null. */
export function nounIn (lines) {
	const words = NOUN.flatMap(expr => lines.map(line => expr.exec(line)?.groups.weapon));
	return words.map(weaponName).find(Boolean) || null;
}

/** What the text calls the weapon in "You gain a bite attack", or null. */
export function attackNameIn (lines) {
	const {weapon, natural} = lines.map(line => NAMED_ATTACK.exec(line)?.groups).find(Boolean) || {};
	return weaponName(weapon || natural);
}

/** "The normal damage of your unarmed strikes or natural weapons" names no weapon. */
const OR_WEAPONS = /(?<=\bunarmed strikes?) or natural weapons?\b/i;

/** Whether a hit only improves the unarmed strike, because no words name a weapon. */
export function isBareStrike ({weapon, line, lines, noun}) {
	if (noun) return false;
	if (IS_STRIKE.test(weapon)) return true;
	const isUnnamed = !weapon || /^(?:it|them|this attack|such an attack)$/i.test(weapon);
	// "Your horns are natural weapons. When you hit with your Unarmed Strike, ..." is a weapon all the same.
	return isUnnamed && BETTER.test(line) && !lines.some(l => IS_WEAPON.test(l.replace(OR_WEAPONS, "")));
}

/**
 * The abilities that a hit can use: {ability, orAbility}. The character uses `orAbility` when it is better, and it is
 * there only when the text allows it.
 */
export function abilitiesOf ({ability = "strength", other}, lines) {
	const first = abilityOf(ability);
	const second = other || otherAbilityIn(lines) || (lines.some(line => WITH_DEXTERITY.test(line)) ? "dexterity" : null);
	const isFixed = !second || abilityOf(second) === first || (!other && first !== "str");
	return isFixed ? {ability: first} : {ability: first, orAbility: abilityOf(second)};
}
