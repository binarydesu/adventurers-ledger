// The words with which the books and homebrew describe a natural weapon. natural-weapons.js walks through the texts, and
// this module knows the sentences: what a hit deals, what the weapon is called, and which ability it uses.
import {ABILITIES, DAMAGE_TYPES, lc} from "../util.js";

export const WORDS = "[a-z' ]{1,60}?";
const DIE = "(?<die>\\d{0,2}d\\d{1,3})(?: points of)?";
const TYPES = DAMAGE_TYPES.join("|");
/** "Bludgeoning, piercing, or slashing damage (your choice)" is bludgeoning in the row. */
const TYPE = `(?<type>${TYPES})(?:(?:, or |, | or )(?:${TYPES}))*`;
export const ABILITY = "strength|dexterity|constitution|intelligence|wisdom|charisma";
const MODIFIER = `(?:\\+|plus) (?:your )?(?<ability>${ABILITY})(?: modifier)?(?: or (?:your )?(?<other>${ABILITY}))?(?: modifier)?\\b(?! modifier\\b)`;
/** "plus 1d6 fire damage". A second part in other words is not clear, and then the first part would be too little. */
const SECOND_DAMAGE = `(?: (?:\\+|plus|and) (?:an (?:extra|additional) )?(?<extraDie>\\d{1,2}d\\d{1,3}) (?<extraType>${TYPES}) damage\\b)?`
	+ "(?! (?:\\+|plus|and) (?:an (?:extra|additional) )?\\d)";
/** "Piercing damage equal to 1d6 + your Strength modifier", and the other orders of these words. */
const DAMAGE = [
	`${TYPE} damage equal to ${DIE} ${MODIFIER}${SECOND_DAMAGE}`,
	// "1 + your Strength modifier": the strike keeps its own damage.
	`${TYPE} damage equal to 1 ${MODIFIER}${SECOND_DAMAGE}`,
	`${DIE} ${MODIFIER} (?:(?:as|in) )?${TYPE} damage\\b${SECOND_DAMAGE}`,
	`damage equal to ${DIE} ${MODIFIER} as ${TYPE} damage\\b${SECOND_DAMAGE}`,
	// Without a modifier the rules for attacks add Strength. Poison and the like would be more damage, and no weapon.
	`${DIE} (?<type>bludgeoning|piercing|slashing)(?:(?:, or |, | or )(?:bludgeoning|piercing|slashing))* damage\\b`
		+ `(?: ${MODIFIER})?(?! (?:\\+|plus) (?:your|that|its)\\b)${SECOND_DAMAGE}`,
	// "1 piercing damage plus 1d4 psychic damage": the strike keeps its own damage.
	`1 ${TYPE} damage plus (?<extraDie>\\d{1,2}d\\d{1,3}) (?<extraType>${TYPES}) damage\\b`,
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

const BODY_PART = "(?:bite|claws?|fangs?|horns?|gore|hoof|hooves|tail|talons?|slam|sting|stinger|tusks?|beak|tentacle)";
/** "You gain a bite attack", "you can make a claw attack", "a natural bite attack": the text calls the weapon an attack. */
export const NAMED_ATTACK = new RegExp(
	`\\byou (?:gain|have|possess|can make) an? (?:natural |melee )?(?<weapon>${BODY_PART}) attack\\b|\\bnatural (?<natural>${BODY_PART}) attack\\b`, "i",
);

/** A weapon that is no unarmed strike: "a natural weapon", "a Bite attack that you may use in place of any weapon attack" */
export const IS_WEAPON = /(?<!\bits )\bnatural (?:melee )?weapons?\b|\battack that you (?:may|can) use in place of any weapon attack\b/i;
const FOR_ROLLS = "for (?:the|their|your) attack and damage rolls";
/** The weapon always uses this ability. */
const OWN_ABILITY = [
	// "You add your Constitution modifier, instead of your Strength modifier, to the attack and damage rolls"
	`\\byou add your (?<ability>${ABILITY}) modifier(?:, instead of your strength modifier,)? to the attack and damage rolls\\b`,
	// "that deal 1d6 slashing damage and use your Dexterity for their attack and damage rolls"
	`\\band use (?:your )?(?<ability>${ABILITY})(?: modifier)? ${FOR_ROLLS}`,
].map(form => new RegExp(form, "i"));
const REACH = "a reach of (?<reach>\\d{1,2}) feet";
/** "It has a reach of 10 feet." */
export const OWN_REACH = new RegExp(`\\b(?:has|have) ${REACH}`, "i");
/** "It has the finesse and reach properties" */
export const REACH_PROPERTY = /\bthe (?:[a-z-]+,? (?:and )?)*reach(?:,? (?:and )?[a-z-]+)* propert(?:y|ies)\b/i;
const WEAPON = `(?:(?<weapon>your ${WORDS})|it|they|th(?:is|ese) (?:(?:manifested )?attacks?|natural weapons?))`;
export const WEAPON_DAMAGE = [
	// "Your claws deal", "This attack has a reach of 10 feet and deals"
	...DAMAGE.map(damage => `^${WEAPON}(?: has ${REACH} and)? (?:can )?deals? ${damage}`),
	// "When making a melee attack with your beak, you have a reach of 5 feet and deal"
	...DAMAGE.map(damage => `^when making a melee attack with (?<weapon>your ${WORDS}), you have ${REACH} and deal ${damage}`),
	// "They are natural weapons with the light property that deal", "a natural weapon, dealing", "natural weapons and deal"
	...DAMAGE.map(damage => `(?<!\\bits )\\bnatural (?:melee )?weapons?\\b[^.,]{0,80}(?:,? (?:that|which|and|and that|and which)|,)? deal(?:s|ing)? ${damage}`),
	// "You gain a bite attack that deals"
	...DAMAGE.map(damage => `^you (?:gain|have|possess) an? (?:natural |melee )?(?<weapon>${BODY_PART}) attack,? (?:that|which) deals ${damage}`),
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
/** A die that grows with the level: "The die becomes 1d8 at 5th level and 1d10 at 11th level." */
const GROWS = /\b(?:increases?|becomes?|grows?|changes?)\b/i;
/** "The d6 becomes a d8", "their d6 damage die becomes a d8": the first die is the old one. */
const OLD_DIE = /\b(?:the|this|their|its|your) \d{0,2}d\d{1,3} (?:damage die )?(?=increases?|becomes?|grows?|changes?)/gi;
/** "If your heart is dark, the die increases to a 1d8", "When both hands are free, …" This is no growth with the level. */
const HAS_CONDITION = /^(?:if|when)\b/i;
/** "The die increases to a d6, or a d8 when both hands are free": the second die has a condition. */
const OR_WHEN = /,? or (?:an? )?\d{0,2}d\d{1,3} (?:when|if|while)\b.*/i;
const OF_MORE_DAMAGE = /\b(?:extra|additional|bonus|poison)\b/i;
/** "The damage increases by 1d6" adds the die. */
const ADDED_DIE = /\bby (?:an? )?(?:additional |extra )?(?<die>\d{0,2}d\d{1,3})\b/i;
/** "The damage increases by 1d6 for each slot level above 1st" is about a spell slot. */
const OF_A_SLOT = /\bslots?\b|\bfor (?:each|every)\b/i;
const DICE = /\b(\d{0,2}d\d{1,3})\b/gi;

/** A trait with this name says nothing about its weapon, so the name comes from the text. */
export const PLAIN_NAME = /^natural (?:melee )?(?:weapon|attack|weaponry)s?$/i;
const NOUN = [
	new RegExp(`\\bhit with (?:an unarmed strike using )?your (?<weapon>${WORDS}), `, "i"),
	new RegExp(`^your (?<weapon>${WORDS}) (?:is|are) (?:an? )?(?:[a-z]+ )?natural (?:melee )?weapons?\\b`, "i"),
	new RegExp(`\\buse your (?<weapon>${WORDS}) to make (?:an )?unarmed strikes?\\b`, "i"),
];

export const abilityOf = word => ABILITIES.find(ability => lc(word).slice(0, 3) === ability) || "str";

/** "d6" is "1d6". */
export const fullDie = die => (/^d/i.test(die) ? `1${die}` : die);

/** "The damage type is slashing or piercing, as you choose", "This damage can be piercing or slashing damage" */
const TYPE_BESIDE = new RegExp(`\\b(?:damage type|type of damage|this damage)\\b[^.]*?\\b(?<type>${TYPES})\\b`, "i");
/** The damage type in another sentence. Without one, it is the type of an unarmed strike. */
export const typeBeside = lines => lines.map(line => TYPE_BESIDE.exec(line)?.groups.type).find(Boolean) || "bludgeoning";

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

/** The levels in a sentence: "at 5th, 11th and 17th level", "when you reach levels 5 (2d8) and 11 (3d8)" */
function levelsIn (line) {
	const [, behind = ""] = line.split(/\blevels?\b(.*)/i);
	const ordinals = /\blevels?\b/i.test(line) ? [...line.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)\b/gi)] : [];
	const numbers = ordinals.length ? ordinals : [...behind.replace(DICE, "").matchAll(/\b(\d{1,2})\b(?! feet)/g)];
	return numbers.map(([, level]) => Number(level));
}

/** "The damage increases by 1d6 at 5th and 11th level": the dice for a weapon with `base`, or null for a die of another size. */
function addedDice (base, added, levels) {
	const [[count, faces], [more, sameFaces]] = [base, added].map(die => die.split("d").map(Number));
	return faces === sameFaces ? levels.map((level, i) => ({level, die: `${count + (more * (i + 1))}d${faces}`})) : null;
}

/** The dice that one sentence gives to later levels: [{level, die}], or null when its words are not clear. */
function growthIn (sentence, base, isHit) {
	const line = sentence.replace(OR_WHEN, "");
	const rest = line.replace(ADDED_DIE, "");
	if (!GROWS.test(line) || OF_MORE_DAMAGE.test(rest) || OF_A_SLOT.test(line)) return [];
	const levels = levelsIn(line);
	const dice = [...rest.replace(OLD_DIE, "").matchAll(DICE)].map(m => fullDie(m[1]));
	const added = ADDED_DIE.exec(line)?.groups.die;
	if (added && !dice.length && levels.length) return base && addedDice(base, fullDie(added), levels);
	// "Your head becomes a natural weapon that deals 1d8 piercing damage" is the damage itself.
	const isNoGrowth = !dice.length || (!levels.length && (HAS_CONDITION.test(line) || (isHit && dice.length === 1)));
	if (isNoGrowth) return [];
	return dice.length === levels.length ? dice.map((die, i) => ({die, level: levels[i]})) : null;
}

/**
 * The dice of the later levels in the sentences from the damage on: [{level, die}]. `base` is the first die, if it is
 * known. Null when a die grows in words that have no known form, because the die of the first level would then be wrong.
 */
export function laterDice (lines, base = null) {
	const found = [];
	for (const [i, line] of lines.entries()) {
		// "At 11th level it increases by 1d8. At 17th level it increases by another 1d8": the second one adds to the first.
		const growth = growthIn(line, found.at(-1)?.die || base, i === 0);
		if (!growth) return null;
		found.push(...growth);
	}
	return found;
}

/** A sentence about the damage of the weapon in a later paragraph, and what shows that a paragraph is about another thing. */
const OF_THE_DAMAGE = /\b(?:this|the|your) (?:unarmed strike )?(?:damage|die|d\d{1,3})\b|\bdamage die\b/i;
const OF_ANOTHER_THING = /\b(?:saving throws?|breath|extra|additional)\b/i;

/** The dice of later levels in the paragraphs behind the weapon, up to the first one that is about another thing. */
export function laterParagraphs (lines) {
	const end = lines.findIndex(line => OF_ANOTHER_THING.test(line));
	const about = end < 0 ? lines : lines.slice(0, end);
	return laterDice(about.filter(line => OF_THE_DAMAGE.test(line))) || [];
}

/** The die of [{level, die}] that a character of this level has reached, or null. */
export function dieAtLevel (later, level) {
	const [reached] = later.filter(l => l.level <= level).sort((a, b) => b.level - a.level);
	return reached ? reached.die : null;
}

/** Whether a hit only improves the unarmed strike, because no words name a weapon. */
export function isBareStrike ({weapon, line, lines, noun}) {
	if (noun) return false;
	if (IS_STRIKE.test(weapon)) return true;
	const isUnnamed = !weapon || /^(?:it|them|this attack|such an attack)$/i.test(weapon);
	// "Your horns are natural weapons. When you hit with your Unarmed Strike, ..." is a weapon all the same.
	return isUnnamed && BETTER.test(line) && !lines.some(l => IS_WEAPON.test(l));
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
