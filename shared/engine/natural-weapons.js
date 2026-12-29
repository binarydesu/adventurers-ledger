// The natural weapons that stand only in the text of a trait or a feat, such as a bite, claws, horns or hooves. The data
// has no field for them. The text counts only with sentences of a fixed form: a missing attack is better than a wrong one.
import {ABILITIES, DAMAGE_TYPES, stripTags, lc} from "../util.js";
import {sentences} from "./text-grants.js";

const MAX_DEPTH = 4;
const MAX_NAME = 80;
/** A longer sentence has no known form. */
const MAX_SENTENCE = 400;

const WORDS = "[a-z' ]{1,60}?";
const DIE = "(?<die>\\d{1,2}d\\d{1,3})";
const TYPE = `(?<type>${DAMAGE_TYPES.join("|")})`;
const MODIFIER = "(?:\\+|plus) your strength (?<dex>or dexterity )?modifier";
/** "Piercing damage equal to 1d6 + your Strength modifier", and the other orders of these words. */
const DAMAGE = [
	`${TYPE} damage equal to ${DIE} ${MODIFIER}`,
	`${DIE} ${MODIFIER} ${TYPE} damage`,
	`damage equal to ${DIE} ${MODIFIER} as ${TYPE} damage`,
];
const HIT = `(?:(?:if|when|whenever) you hit with (?<weapon>${WORDS}), |on a hit, )`;
const DEALS = `(?:you (?:can )?deal|(?:the (?:strike|attack)|your ${WORDS}|it|they) deals?|the target takes)`;

/** What a hit with an unarmed strike deals. */
const STRIKES = [
	...DAMAGE.map(damage => `^${HIT}${DEALS} ${damage}\\b`),
	...DAMAGE.map(damage => `^you can use your (?<weapon>${WORDS}) to make unarmed strikes, which deal ${damage}\\b`),
	`^your unarmed strikes with your (?<weapon>${WORDS}) deal ${DIE} ${TYPE} damage(?: on a hit)?\\.$`,
	`^you are proficient with your unarmed strikes, which deal ${DIE} ${TYPE} damage on a hit\\.$`,
].map(form => new RegExp(form, "i"));
/** A better unarmed strike, such as the one of a fighting style, is no weapon of its own. */
const BETTER_STRIKE = new RegExp(`^your unarmed strikes? (?:can )?deals? ${DAMAGE[0]}(?: on a hit)?\\.$`, "i");
const IS_STRIKE = /\bunarmed strikes?\b/i;

/** A weapon that is no unarmed strike. Its text names the ability for the rolls. */
const IS_WEAPON = /\bis a natural weapon, which counts as a simple melee weapon with which you are proficient\.$/i;
const OWN_ABILITY = /^you add your (?<ability>[a-z]+) modifier(?:, instead of your strength modifier,)? to the attack and damage rolls\b/i;
const WEAPON_DAMAGE = new RegExp(`^it deals ${DIE} ${TYPE} damage on a hit\\.$`, "i");

/** A weapon that the character has only for a time, or from a later level on, gives no attack. */
const FOR_A_TIME = /\b(?:(?:beginning|starting) at|at \d+(?:st|nd|rd|th) level|you reach|while|until|during|shifted|rage|raging|transform(?:ed|s)?|minutes?|hours?|rounds?)\b/i;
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
const isAlways = lines => !lines.some(line => FOR_A_TIME.test(line));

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
 * The natural weapon in the sentences of one paragraph, or null. `before` are the sentences of the paragraphs before it:
 * the first one can say that the character has several weapons for unarmed strikes, and each of the others names one.
 */
function readParagraph (name, lines, before) {
	if (lines.some(line => line.length > MAX_SENTENCE) || !isAlways(before)) return null;
	const find = expr => {
		const at = lines.findIndex(line => expr.test(line));
		return at >= 0 && isAlways(lines.slice(0, at + 1)) ? expr.exec(lines[at]).groups : null;
	};
	const isStrike = line => IS_STRIKE.test(line);
	const isOwn = lines.some(isStrike);
	if (isOwn || before.some(isStrike)) {
		const better = find(BETTER_STRIKE);
		if (better) return {die: better.die, better: true};
		const strike = STRIKES.map(find).find(Boolean);
		if (!strike) return null;
		// "Your horns are natural weapons. When you hit with your Unarmed Strike, ..." is a weapon all the same.
		if (IS_STRIKE.test(strike.weapon) && !nounIn(lines)) return {die: strike.die, better: true};
		const named = /^your /i.test(strike.weapon || "") ? weaponName(strike.weapon.slice(5)) : null;
		const shown = isOwn ? (PLAIN_NAME.test(name) && nounIn(lines)) || name : named;
		return shown ? {name: shown, die: strike.die, type: lc(strike.type), ability: "str", unarmed: true, ...(strike.dex ? {dex: true} : {})} : null;
	}
	if (!lines.some(line => IS_WEAPON.test(line))) return null;
	const weapon = find(WEAPON_DAMAGE);
	return weapon ? {name, die: weapon.die, type: lc(weapon.type), ability: abilityOf(find(OWN_ABILITY)?.ability), unarmed: false} : null;
}

/** `above` are the sentences that stand before this block. */
function readEntries (name, entries, above, depth) {
	if (!Array.isArray(entries) || depth > MAX_DEPTH) return [];
	const before = [...above];
	return entries.flatMap(entry => {
		if (typeof entry === "string") {
			const lines = sentences(entry);
			const weapon = readParagraph(name, lines, before);
			before.push(...lines);
			return weapon || [];
		}
		if (["entries", "section", undefined].includes(entry?.type)) return readEntries(entry?.name || name, entry?.entries, before, depth + 1);
		// A list of named entries can have options that the player did not take.
		const items = entry.type === "list" && Array.isArray(entry.items) && !before.some(line => CHOICE.test(line)) ? entry.items : [];
		// The points of a list do not depend on each other.
		return items.filter(item => typeof item === "string").flatMap(item => readEntries(name, [item], before, depth + 1));
	});
}

/** The features of classes do not count, because their weapons belong to a state such as Rage. */
const readFeatures = named => named.filter(n => n.origin !== "class")
	.flatMap(({name, entries}) => readEntries(name, entries, [], 0).map(weapon => ({...weapon, feature: name})));

/**
 * The natural weapons of the named features: [{name, die, type, ability, unarmed, dex?, feature}]. `unarmed`: the
 * character makes unarmed strikes with it, and `dex`: with Dexterity when it is better. `feature` is the name of the
 * feature with the text.
 */
export function naturalWeapons (named) {
	const found = new Map();
	for (const weapon of readFeatures(named).filter(w => !w.better)) {
		const name = String(weapon.name).slice(0, MAX_NAME);
		if (!found.has(lc(name))) found.set(lc(name), {...weapon, name});
	}
	return [...found.values()];
}

/** The dice that features give to the unarmed strike itself. */
export const unarmedDice = named => readFeatures(named).filter(w => w.better).map(w => w.die);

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
