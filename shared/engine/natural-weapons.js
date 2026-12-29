// The natural weapons that stand only in the text of a trait or a feat, such as a bite, claws, horns or hooves. The data
// has no field for them. The text counts only with sentences of a fixed form: a missing attack is better than a wrong one.
import {ABILITIES, DAMAGE_TYPES, stripTags, lc} from "../util.js";
import {sentences} from "./text-grants.js";

const MAX_DEPTH = 4;
const MAX_NAME = 80;
/** A longer sentence has no known form. */
const MAX_SENTENCE = 400;

const DIE = "(?<die>\\d{1,2}d\\d{1,3})";
const TYPE = `(?<type>${DAMAGE_TYPES.join("|")})`;
const STRENGTH = "(?:\\+|plus) your strength modifier";
const HIT = "^(?:if|when|whenever) you hit with (?<weapon>[a-z' ]{1,60}), ";

/** What a hit with an unarmed strike deals, in the forms of the older and the newer books. */
const STRIKES = [
	new RegExp(`${HIT}(?:you (?:can )?deal|(?:the strike|it) deals|the target takes) ${TYPE} damage equal to ${DIE} ${STRENGTH}\\b`, "i"),
	new RegExp(`${HIT}(?:you (?:can )?deal|(?:the strike|it) deals|the target takes) ${DIE} ${STRENGTH} ${TYPE} damage\\b`, "i"),
	new RegExp(`^you are proficient with your unarmed strikes, which deal ${DIE} ${TYPE} damage on a hit\\.$`, "i"),
];
/** A better unarmed strike, such as the one of a fighting style, is no weapon of its own. */
const BETTER_STRIKE = new RegExp(`^your unarmed strikes? (?:can )?deals? ${TYPE} damage equal to ${DIE} ${STRENGTH}(?: on a hit)?\\.$`, "i");
const IS_STRIKE = /\bunarmed strikes?\b/i;

/** A weapon that is no unarmed strike. Its text names the ability for the rolls. */
const IS_WEAPON = /\bis a natural weapon, which counts as a simple melee weapon with which you are proficient\.$/i;
const OWN_ABILITY = /^you add your (?<ability>[a-z]+) modifier(?:, instead of your strength modifier,)? to the attack and damage rolls\b/i;
const WEAPON_DAMAGE = new RegExp(`^it deals ${DIE} ${TYPE} damage on a hit\\.$`, "i");

/** A weapon that the character has only for a time gives no attack. */
const FOR_A_TIME = /\b(?:while|until|during|shifted|rage|raging|transform(?:ed|s)?|minutes?|hours?|rounds?)\b/i;

const abilityOf = word => ABILITIES.find(ability => lc(word).slice(0, 3) === ability) || "str";
const isAlways = lines => !lines.some(line => FOR_A_TIME.test(line));

/** "your constrict attack" is "Constrict". Null for "it" and "them", which name nothing. */
function nameIn (words) {
	const [, name] = /^your (.+?)(?: attack)?$/i.exec(words || "") || [];
	return name ? name.charAt(0).toUpperCase() + name.slice(1) : null;
}

/**
 * The natural weapon in the sentences of one paragraph, or null. `before` are the sentences of the paragraphs before it:
 * the first one can say that the character has several weapons for unarmed strikes, and each of the others names one.
 */
function readParagraph (lines, before) {
	if (lines.some(line => line.length > MAX_SENTENCE)) return null;
	const find = expr => {
		const at = lines.findIndex(line => expr.test(line));
		return at >= 0 && isAlways(lines.slice(0, at + 1)) ? expr.exec(lines[at]).groups : null;
	};
	const better = find(BETTER_STRIKE);
	if (better) return {die: better.die, better: true};
	const readStrike = () => {
		const strike = STRIKES.map(find).find(Boolean);
		return strike ? {die: strike.die, type: lc(strike.type), ability: "str", unarmed: true, weapon: strike.weapon} : null;
	};
	const isStrike = line => IS_STRIKE.test(line);
	if (lines.some(isStrike)) {
		const {weapon, ...strike} = readStrike() || {};
		return IS_STRIKE.test(weapon) ? {die: strike.die, better: true} : strike;
	}
	if (before.some(isStrike)) {
		const {weapon, ...strike} = (isAlways(before) && readStrike()) || {};
		const name = nameIn(weapon);
		return name ? {...strike, name} : null;
	}
	if (!lines.some(line => IS_WEAPON.test(line))) return null;
	const weapon = find(WEAPON_DAMAGE);
	return weapon ? {die: weapon.die, type: lc(weapon.type), ability: abilityOf(find(OWN_ABILITY)?.ability), unarmed: false} : null;
}

function readEntries (name, entries, depth) {
	if (!Array.isArray(entries) || depth > MAX_DEPTH) return [];
	const before = [];
	return entries.flatMap(entry => {
		if (typeof entry === "string") {
			const lines = sentences(entry);
			const weapon = {name, ...readParagraph(lines, before)};
			before.push(...lines);
			return weapon;
		}
		if (["entries", "section", undefined].includes(entry?.type)) return readEntries(entry?.name || name, entry?.entries, depth + 1);
		// A list of named entries can have options that the player did not take.
		const items = entry.type === "list" && Array.isArray(entry.items) ? entry.items : [];
		return readEntries(name, items.filter(item => typeof item === "string"), depth + 1);
	}).filter(weapon => weapon.die);
}

/** The features of classes do not count, because their weapons belong to a state such as Rage. */
const readFeatures = named => named.filter(n => n.origin !== "class")
	.flatMap(({name, entries}) => readEntries(name, entries, 0).map(weapon => ({...weapon, feature: name})));

/**
 * The natural weapons of the named features: [{name, die, type, ability, unarmed, feature}]. `unarmed`: the character
 * makes unarmed strikes with it. `feature` is the name of the feature with the text.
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

/** "You can make a special attack with your bite": the words of a feature that uses a natural weapon in its own way. */
const SPECIAL_ATTACK = /\byou can make (?:an|one|a special) attack with your ([a-z' ]{1,60}?)(?=[.,;]| as an? )/gi;

/** The names of the weapons with which a feature attacks in its own way, in lower case. */
function weaponsOf ({entries}) {
	const texts = Array.isArray(entries) ? entries.filter(entry => typeof entry === "string") : [];
	return [...texts.map(entry => stripTags(entry)).join(" ").matchAll(SPECIAL_ATTACK)].map(([, weapon]) => lc(weapon));
}

/** Whether a trait or a feat, as {origin, entries}, attacks with a natural weapon in its own way. */
export const attacksWithNaturalWeapon = feature => feature.origin !== "class" && weaponsOf(feature).length > 0;

/**
 * The attack that a row of the action list makes with a natural weapon, such as a bite with a bonus action, or null. It
 * has the numbers of `attacks`, and the name and the id of the row.
 */
export function specialAttack (row, attacks) {
	const weapons = row.spell || row.origin?.type === "item" ? [] : weaponsOf(row);
	const attack = weapons.length ? attacks.find(a => a.natural && weapons.includes(lc(a.name))) : null;
	return attack ? {...attack, id: row.id, name: row.name} : null;
}
