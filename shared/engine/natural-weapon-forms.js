// The words with which the books and homebrew describe a natural weapon. natural-weapons.js walks through the texts, and
// this module knows the sentences: what a hit deals, what the weapon is called, and which ability it uses.
import {ABILITIES, DAMAGE_TYPES, lc} from "../util.js";

export const WORDS = "[a-z' ]{1,60}?";
const DIE = "(?<die>\\d{0,2}d\\d{1,3})(?: points of)?";
const TYPES = DAMAGE_TYPES.join("|");
/** "Bludgeoning, piercing, or slashing damage (your choice)" is bludgeoning in the row. */
const TYPE = `(?<type>${TYPES})(?:(?:, or |, | or )(?:${TYPES}))*`;
const MODIFIER = "(?:\\+|plus) (?:your )?(?<ability>strength|dexterity|constitution)(?: or (?:your )?(?<other>strength|dexterity))?(?: modifier)?\\b";
/** "Piercing damage equal to 1d6 + your Strength modifier", and the other orders of these words. */
const DAMAGE = [
	`${TYPE} damage equal to ${DIE} ${MODIFIER}`,
	`${DIE} ${MODIFIER} (?:(?:as|in) )?${TYPE} damage\\b`,
	`damage equal to ${DIE} ${MODIFIER} as ${TYPE} damage\\b`,
	// Without a modifier the rules for attacks add Strength. Poison and the like would be more damage, and no weapon.
	`${DIE} (?<type>bludgeoning|piercing|slashing)(?:(?:, or |, | or )(?:bludgeoning|piercing|slashing))* damage\\b`
		+ `(?: ${MODIFIER})?(?! (?:\\+|plus) (?:your|that|its)\\b)`,
	// "1 piercing damage plus 1d4 psychic damage": the strike keeps its own damage.
	`1 ${TYPE} damage plus (?<extraDie>\\d{1,2}d\\d{1,3}) (?<extraType>${TYPES}) damage\\b`,
	// Without a type it is the one of an unarmed strike.
	`damage equal to ${DIE} ${MODIFIER}(?! as )`,
];
const DEALS = `(?:${[
	"you (?:can )?(?:deal|inflict)", "you can have the strike deal", "(?:the|this) (?:unarmed )?(?:strike|attack) deals?",
	`(?:your ${WORDS}|it|they) deals?`, "the target takes",
].join("|")})`;
/** What stands before the damage. The comments have an example for each form. */
const STARTS_OF_HIT = [
	// "If you hit with your claws, you deal"
	`(?:if|when|whenever) you hit (?:(?:a|the) (?:target|creature) )?with (?<weapon>${WORDS}),? ${DEALS}`,
	// "If you hit, the target takes"
	`(?:if|when|whenever) (?:you|it|they|the (?:strike|attack)) hits?, ${DEALS}`,
	// "On a hit with your claws, you deal"
	`on a hit(?: with (?<weapon>${WORDS}))?, ${DEALS}`,
	// "When you make an unarmed strike with your claws, you deal"
	`when(?:ever)? you (?:do|do so|make an unarmed strike(?: (?:using|with) (?<weapon>${WORDS}))?), ${DEALS}`,
	// "When you use your bite attack to make an unarmed strike, you deal"
	`when(?:ever)? you use (?<weapon>your ${WORDS}) to make an unarmed strike, ${DEALS}`,
	// "When you deal damage with your claws, you can deal"
	`when(?:ever)? you (?:use your unarmed strike (?:and|to) )?deal damage(?: with (?<weapon>${WORDS}))?, ${DEALS}`,
	// "You can use your claws to make unarmed strikes, which deal"
	`(?:you|your|each)\\b[^.]{1,160}\\bunarmed strikes?(?: with (?<weapon>${WORDS})| to ${WORDS})?,? (?:which deals?|that deals?|dealing)`,
	// "Your unarmed strikes with your claws deal"
	`your (?:[a-z']+ )?unarmed (?:strikes?|attacks?)(?: made)?(?: with (?<weapon>${WORDS}))? (?:now |can )?(?:deals?|inflicts?)`,
];

/** What a hit with an unarmed strike deals. */
export const STRIKES = [
	...STARTS_OF_HIT.flatMap(start => DAMAGE.map(damage => `^${start} ${damage}`)),
	`^your unarmed strikes? with (?<weapon>your ${WORDS}) uses? an? ${DIE} (?:as|for) (?:its|their|the) damage die,?`
		+ ` and (?:it |they )?deals? ${TYPE} damage\\b`,
	`^you are proficient with your unarmed strikes, which deal ${DIE} ${TYPE} damage on a hit\\.$`,
].map(form => new RegExp(form, "i"));
/** "Your unarmed strikes deal 1d6 ..." without a word about a weapon is a better unarmed strike: feature-weapons.js reads it. */
const BETTER = /^your (?:[a-z']+ )?unarmed (?:strikes?|attacks?)\b/i;
export const IS_STRIKE = /\bunarmed (?:strikes?|attacks?)\b/i;

/** A weapon that is no unarmed strike. The text can name the ability for the rolls. */
export const IS_WEAPON = /\bnatural (?:melee )?weapons?\b/i;
export const OWN_ABILITY = /^you add your (?<ability>[a-z]+) modifier(?:, instead of your strength modifier,)? to the attack and damage rolls\b/i;
export const WEAPON_DAMAGE = [
	...DAMAGE.map(damage => `^(?:your (?<weapon>${WORDS})|it|they|this attack)(?: has a reach of (?<reach>\\d{1,2}) feet and)? deals? ${damage}`),
	// "When making a melee attack with your beak, you have a reach of 5 feet and deal"
	...DAMAGE.map(damage => `^when making a melee attack with your (?<weapon>${WORDS}), you have a reach of (?<reach>\\d{1,2}) feet and deal ${damage}`),
	...DAMAGE.map(damage => `\\bnatural (?:melee )?weapons?(?: attack)? that (?:deals?|does|do) ${damage}`),
].map(form => new RegExp(form, "i"));

/** "You can use Strength or Dexterity for the attack and damage rolls." */
const WITH_DEXTERITY = /\bstrength or (?:your )?dexterity\b|\bdexterity (?:modifier )?(?:instead of|in place of|rather than) (?:your )?strength\b|\bfinesse\b/i;
/** A die that grows with the level: "The die becomes 1d8 at 5th level and 1d10 at 11th level." */
const GROWS = /\b(?:increases?|becomes?|grows?|changes?)\b/i;
/** "The d6 becomes a d8": the first die is the old one. */
const OLD_DIE = /\b(?:the|this) \d{0,2}d\d{1,3} (?=increases?|becomes?|grows?|changes?)/gi;
/** "If your heart is dark, the die increases to a 1d8." Not every character has this. */
const FOR_SOME = /^if your\b/i;
const OF_MORE_DAMAGE = /\b(?:extra|additional|bonus|poison)\b/i;
const LEVELS = /\b(\d{1,2})(?:st|nd|rd|th)[ -]level\b|\blevels? (\d{1,2})\b/gi;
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

/** "constrict attack" is "Constrict". Null for words that name two weapons. */
export function weaponName (words) {
	const name = String(words || "").replace(/ while .*$| attack$| as (?:an? )?natural (?:melee )?weapons?$/i, "").trim();
	return name && !IS_STRIKE.test(name) && !/ (?:and|or) /i.test(name) ? name.charAt(0).toUpperCase() + name.slice(1) : null;
}

/** The name of the weapon in the text, or null. */
export function nounIn (lines) {
	const words = NOUN.flatMap(expr => lines.map(line => expr.exec(line)?.groups.weapon));
	return words.map(weaponName).find(Boolean) || null;
}

/**
 * The dice of the later levels in the sentences after the damage: [{level, die}]. Null when a die grows in words that
 * have no known form, because the die of the first level would then be wrong.
 */
export function laterDice (lines) {
	const out = [];
	for (const line of lines) {
		if (!GROWS.test(line) || OF_MORE_DAMAGE.test(line) || FOR_SOME.test(line)) continue;
		const dice = [...line.replace(OLD_DIE, "").matchAll(DICE)].map(m => fullDie(m[1]));
		const levels = [...line.matchAll(LEVELS)].map(m => Number(m[1] || m[2]));
		if (!dice.length) continue;
		if (dice.length !== levels.length) return null;
		out.push(...dice.map((die, i) => ({die, level: levels[i]})));
	}
	return out;
}

/** Whether a hit only improves the unarmed strike, because no words name a weapon. */
export function isBareStrike ({weapon, line, lines, noun}) {
	if (noun) return false;
	if (IS_STRIKE.test(weapon)) return true;
	const isUnnamed = !weapon || /^(?:it|them|this attack|such an attack)$/i.test(weapon);
	// "Your horns are natural weapons. When you hit with your Unarmed Strike, ..." is a weapon all the same.
	return isUnnamed && BETTER.test(line) && !lines.some(l => IS_WEAPON.test(l));
}

/** The abilities that a hit can use: `ability`, and `dex` when Dexterity can take its place. */
export function abilitiesOf ({ability = "strength", other}, lines) {
	const [first, second] = [abilityOf(ability), other ? abilityOf(other) : null];
	const isFree = first !== "con" && (second && second !== first || (first === "str" && lines.some(line => WITH_DEXTERITY.test(line))));
	return isFree ? {ability: "str", dex: true} : {ability: first};
}
