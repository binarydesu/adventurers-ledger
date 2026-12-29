// The natural weapons that stand only in the text of a trait or a feat, such as a bite, claws, horns or hooves. The data
// has no field for them. The text counts only with sentences of a fixed form: a missing attack is better than a wrong one.
import {ABILITIES, DAMAGE_TYPES, stripTags, lc} from "../util.js";
import {timeOf} from "./attack-time.js";
import {sentences} from "./text-grants.js";

const MAX_DEPTH = 4;
const MAX_NAME = 80;
/** A longer sentence has no known form. */
const MAX_SENTENCE = 400;

const WORDS = "[a-z' ]{1,60}?";
const DIE = "(?<die>\\d{1,2}d\\d{1,3})";
const TYPES = DAMAGE_TYPES.join("|");
/** "Slashing or piercing damage (your choice)" is slashing in the row. */
const TYPE = `(?<type>${TYPES})(?:,? or (?:${TYPES}))?`;
const MODIFIER = "(?:\\+|plus) (?:your )?(?<ability>strength|dexterity|constitution)(?: or (?:your )?(?<other>strength|dexterity))?(?: modifier)?\\b";
/** "Piercing damage equal to 1d6 + your Strength modifier", and the other orders of these words. */
const DAMAGE = [
	`${TYPE} damage equal to ${DIE} ${MODIFIER}`,
	`${DIE} ${MODIFIER} (?:(?:as|in) )?${TYPE} damage\\b`,
	`damage equal to ${DIE} ${MODIFIER} as ${TYPE} damage\\b`,
	// Without a modifier the rules for attacks add Strength. Poison and the like would be more damage, and no weapon.
	`${DIE} (?<type>bludgeoning|piercing|slashing) damage\\b(?: ${MODIFIER})?`,
	// Without a type it is the one of an unarmed strike.
	`damage equal to ${DIE} ${MODIFIER}(?! as )`,
];
const DEALS = `(?:${[
	"you (?:can )?(?:deal|inflict)", "you can have the strike deal", "(?:the|this) (?:unarmed )?(?:strike|attack) deals?",
	`(?:your ${WORDS}|it|they) deals?`, "the target takes",
].join("|")})`;
/** What stands before the damage. */
const STARTS_OF_HIT = [
	`(?:if|when|whenever) you hit (?:(?:a|the) (?:target|creature) )?with (?<weapon>${WORDS}),? ${DEALS}`,
	`(?:if|when|whenever) (?:you|it|they|the (?:strike|attack)) hits?, ${DEALS}`,
	`on a hit(?: with (?<weapon>${WORDS}))?, ${DEALS}`,
	`when(?:ever)? you (?:do|do so|make an unarmed strike(?: (?:using|with) (?<weapon>${WORDS}))?), ${DEALS}`,
	`when(?:ever)? you (?:use your unarmed strike (?:and|to) )?deal damage(?: with (?<weapon>${WORDS}))?, ${DEALS}`,
	`(?:you|your|each)\\b[^.]{1,160}\\bunarmed strikes?(?: with (?<weapon>${WORDS}))?,? (?:which deals?|that deals?|dealing)`,
	`your (?:[a-z']+ )?unarmed (?:strikes?|attacks?)(?: made)?(?: with (?<weapon>${WORDS}))? (?:now |can )?(?:deals?|inflicts?)`,
];

/** What a hit with an unarmed strike deals. */
const STRIKES = [
	...STARTS_OF_HIT.flatMap(start => DAMAGE.map(damage => `^${start} ${damage}`)),
	`^your unarmed strikes? with (?<weapon>your ${WORDS}) uses? an? ${DIE} (?:as|for) (?:its|their|the) damage die,?`
		+ ` and (?:it |they )?deals? ${TYPE} damage\\b`,
	`^you are proficient with your unarmed strikes, which deal ${DIE} ${TYPE} damage on a hit\\.$`,
].map(form => new RegExp(form, "i"));
/** "Your unarmed strikes deal 1d6 ..." without a word about a weapon is a better unarmed strike: feature-weapons.js reads it. */
const BETTER = /^your (?:[a-z']+ )?unarmed (?:strikes?|attacks?)\b/i;
const IS_STRIKE = /\bunarmed (?:strikes?|attacks?)\b/i;

/** A weapon that is no unarmed strike. The text can name the ability for the rolls. */
const IS_WEAPON = /\bnatural (?:melee )?weapons?\b/i;
const OWN_ABILITY = /^you add your (?<ability>[a-z]+) modifier(?:, instead of your strength modifier,)? to the attack and damage rolls\b/i;
const WEAPON_DAMAGE = [
	...DAMAGE.map(damage => `^(?:your (?<weapon>${WORDS})|it|they|this attack) deals? ${damage}`),
	...DAMAGE.map(damage => `\\bnatural (?:melee )?weapons?(?: attack)? that (?:deals?|does|do) ${damage}`),
].map(form => new RegExp(form, "i"));

/** "You can use Strength or Dexterity for the attack and damage rolls." */
const WITH_DEXTERITY = /\bstrength or (?:your )?dexterity\b|\bdexterity (?:modifier )?(?:instead of|in place of|rather than) (?:your )?strength\b|\bfinesse\b/i;
/** A die that grows with the level: "The die becomes 1d8 at 5th level and 1d10 at 11th level." */
const GROWS = /\b(?:increases?|becomes?|grows?|changes?)\b/i;
const OF_MORE_DAMAGE = /\b(?:extra|additional|bonus|poison)\b/i;
const LEVELS = /\b(\d{1,2})(?:st|nd|rd|th)[ -]level\b|\blevels? (\d{1,2})\b/gi;
const DICE = /\b(\d{0,2}d\d{1,3})\b/gi;

/** A weapon from a later level on gives no attack. */
const LATER = /\b(?:(?:beginning|starting) at|at \d+(?:st|nd|rd|th) level|you reach)\b/i;
/** What stands below such words can be an option that the player did not take. */
const CHOICE = /\b(?:choose|chosen|choice|one of the following)\b/i;

/** A trait with this name says nothing about its weapon, so the name comes from the text. */
const PLAIN_NAME = /^natural (?:melee )?(?:weapon|attack|weaponry)s?$/i;
const NOUN = [
	new RegExp(`\\bhit with (?:an unarmed strike using )?your (?<weapon>${WORDS}), `, "i"),
	new RegExp(`^your (?<weapon>${WORDS}) (?:is|are) (?:an? )?(?:[a-z]+ )?natural (?:melee )?weapons?\\b`, "i"),
	new RegExp(`\\buse your (?<weapon>${WORDS}) to make (?:an )?unarmed strikes?\\b`, "i"),
];

const abilityOf = word => ABILITIES.find(ability => lc(word).slice(0, 3) === ability) || "str";
const isThere = lines => !lines.some(line => LATER.test(line));

/** "constrict attack" is "Constrict". Null for words that name two weapons. */
function weaponName (words) {
	const name = String(words || "").replace(/ attack$| as (?:an? )?natural (?:melee )?weapons?$/i, "").trim();
	return name && !IS_STRIKE.test(name) && !/ (?:and|or) /i.test(name) ? name.charAt(0).toUpperCase() + name.slice(1) : null;
}

/** The name of the weapon in the text, or null. */
function nounIn (lines) {
	const words = NOUN.flatMap(expr => lines.map(line => expr.exec(line)?.groups.weapon));
	return words.map(weaponName).find(Boolean) || null;
}

/**
 * The dice of the later levels in the sentences after the damage: [{level, die}]. Null when a die grows in words that
 * have no known form, because the die of the first level would then be wrong.
 */
function laterDice (lines) {
	const out = [];
	for (const line of lines) {
		if (!GROWS.test(line) || OF_MORE_DAMAGE.test(line)) continue;
		const dice = [...line.matchAll(DICE)].map(m => (/^d/i.test(m[1]) ? `1${m[1]}` : m[1]));
		const levels = [...line.matchAll(LEVELS)].map(m => Number(m[1] || m[2]));
		if (!dice.length) continue;
		if (dice.length !== levels.length) return null;
		out.push(...dice.map((die, i) => ({die, level: levels[i]})));
	}
	return out;
}

/** Whether a hit only improves the unarmed strike, because no words name a weapon. */
function isBareStrike ({weapon, line, lines, noun}) {
	if (noun) return false;
	if (IS_STRIKE.test(weapon)) return true;
	const isUnnamed = !weapon || /^(?:it|them|this attack|such an attack)$/i.test(weapon);
	// "Your horns are natural weapons. When you hit with your Unarmed Strike, ..." is a weapon all the same.
	return isUnnamed && BETTER.test(line) && !lines.some(l => IS_WEAPON.test(l));
}

/** The abilities that a hit can use: `ability`, and `dex` when Dexterity can take its place. */
function abilitiesOf ({ability = "strength", other}, lines) {
	const [first, second] = [abilityOf(ability), other ? abilityOf(other) : null];
	const isFree = first !== "con" && (second && second !== first || (first === "str" && lines.some(line => WITH_DEXTERITY.test(line))));
	return isFree ? {ability: "str", dex: true} : {ability: first};
}

/**
 * The natural weapon in the sentences of one paragraph, or null. `before` are the sentences of the paragraphs before it:
 * the first one can say that the character has several weapons for unarmed strikes, and each of the others names one.
 */
function readParagraph ({name, feature}, lines, before) {
	if (lines.some(line => line.length > MAX_SENTENCE) || !isThere(before)) return null;
	/** The first form that a sentence has: {groups, at}. */
	const find = exprs => {
		for (const expr of exprs) {
			const at = lines.findIndex(line => expr.test(line));
			if (at >= 0 && isThere(lines.slice(0, at + 1))) return {groups: expr.exec(lines[at]).groups, at};
		}
		return null;
	};
	const isStrike = line => IS_STRIKE.test(line);
	const isOwn = lines.some(isStrike) || lines.some(line => IS_WEAPON.test(line));
	const unarmed = lines.some(isStrike) || before.some(isStrike);
	const hit = (unarmed && find(STRIKES)) || (lines.some(line => IS_WEAPON.test(line)) && find(WEAPON_DAMAGE));
	if (!hit) return null;
	const {groups: {weapon = "", die, type = "bludgeoning", ...words}, at} = hit;
	const noun = nounIn(lines);
	const later = laterDice(lines.slice(at));
	if (!later) return null;
	if (isBareStrike({weapon, line: lines[at], lines, noun})) return {die, better: true};
	const named = weaponName(/^your /i.test(weapon) && !IS_STRIKE.test(weapon) ? weapon.slice(5) : "");
	const shown = isOwn ? (PLAIN_NAME.test(name) && noun) || name : named;
	if (!shown) return null;
	const when = timeOf([...before, ...lines.slice(0, at + 1)], feature);
	const own = unarmed ? null : find([OWN_ABILITY])?.groups.ability;
	return {
		name: shown, die, type: lc(type), unarmed, ...(when ? {when} : {}),
		...(own ? {ability: abilityOf(own)} : abilitiesOf(words, lines)), ...(later.length ? {later} : {}),
	};
}

/** `above` are the sentences that stand before this block. */
function readEntries (named, entries, above, depth) {
	if (!Array.isArray(entries) || depth > MAX_DEPTH) return [];
	const before = [...above];
	return entries.flatMap(entry => {
		if (typeof entry === "string") {
			const lines = sentences(entry);
			const weapon = readParagraph(named, lines, before);
			before.push(...lines);
			return weapon || [];
		}
		if (["entries", "section", undefined].includes(entry?.type)) {
			return readEntries({...named, name: entry?.name || named.name}, entry?.entries, before, depth + 1);
		}
		// A list of named entries can have options that the player did not take.
		const items = entry.type === "list" && Array.isArray(entry.items) && !before.some(line => CHOICE.test(line)) ? entry.items : [];
		// The points of a list do not depend on each other.
		return items.filter(item => typeof item === "string").flatMap(item => readEntries(named, [item], before, depth + 1));
	});
}

/** The features of classes do not count, because their weapons belong to a state such as Rage. */
const readFeatures = named => named.filter(n => n.origin !== "class")
	.flatMap(({name, entries}) => readEntries({name, feature: name}, entries, [], 0).map(weapon => ({...weapon, feature: name})));

/**
 * The natural weapons of the named features at a character level: [{name, die, type, ability, unarmed, dex?, when?, feature}].
 * `unarmed`: the character makes unarmed strikes with it, and `dex`: with Dexterity when it is better. `feature` is the
 * name of the feature with the text, and `when` the time for which the weapon exists (attack-time.js).
 */
export function naturalWeapons (named, level = 1) {
	const found = new Map();
	for (const {later = [], ...weapon} of readFeatures(named).filter(w => !w.better)) {
		const reached = later.filter(l => l.level <= level).sort((a, b) => b.level - a.level)[0];
		if (reached) weapon.die = reached.die;
		const name = String(weapon.name).slice(0, MAX_NAME);
		if (!found.has(lc(name))) found.set(lc(name), {...weapon, name});
	}
	return [...found.values()];
}

// The words of a feature that uses a natural weapon in its own way: "You can make a special attack with your bite."
const ONE_ATTACK = "(?:an|one|a)(?: special)?(?: melee)?(?: weapon)? attack";
const STARTS = `(?:\\b(?:you can|bonus action to|reaction to) make|(?<=\\b(?:bonus action|reaction), )making) ${ONE_ATTACK}`;
const SPECIAL_ATTACK = new RegExp(`${STARTS}(?: against [a-z ]{1,40}?)? with your (${WORDS})(?=[.,;]| (?:as an?|against|to|at) )`, "gi");

/** The names of the weapons with which a feature attacks in its own way, in lower case. */
function weaponsOf ({entries}) {
	const texts = Array.isArray(entries) ? entries.filter(entry => typeof entry === "string") : [];
	return [...texts.map(entry => stripTags(entry)).join(" ").matchAll(SPECIAL_ATTACK)].map(([, weapon]) => lc(weapon));
}

/** Whether a trait or a feat, as {origin, entries}, attacks with a natural weapon in its own way. */
export const attacksWithNaturalWeapon = feature => feature.origin !== "class" && weaponsOf(feature).length > 0;

/**
 * The attack that a row of the action list makes with a natural weapon, such as a bite with a bonus action, or null. It
 * has the numbers of `attacks`, and the name and the id of the row. "Claws" also means a weapon such as "Sharp Claws".
 */
export function specialAttack (row, attacks) {
	const weapons = row.spell || row.origin?.type === "item" ? [] : weaponsOf(row);
	const isMeant = ({name}) => weapons.some(weapon => lc(name) === weapon || lc(name).endsWith(` ${weapon}`));
	const attack = weapons.length ? attacks.find(a => a.natural && isMeant(a)) : null;
	return attack ? {...attack, id: row.id, name: row.name} : null;
}
