// The natural weapons that stand only in the text of a trait or a feat, such as a bite, claws, horns or hooves. The data
// has no field for them. The text counts only with sentences of a fixed form: a missing attack is better than a wrong one.
import {stripTags, lc} from "../util.js";
import {timeOf} from "./attack-time.js";
import {
	IS_STRIKE, IS_WEAPON, OWN_ABILITY, PLAIN_NAME, STRIKES, WEAPON_DAMAGE, WORDS, abilitiesOf, abilityOf, isBareStrike, laterDice, nounIn, weaponName,
} from "./natural-weapon-forms.js";
import {sentences} from "./text-grants.js";

const MAX_DEPTH = 4;
const MAX_NAME = 80;
/** A longer sentence has no known form. */
const MAX_SENTENCE = 400;

/** A weapon from a later level on gives no attack. */
const LATER = /\b(?:(?:beginning|starting) at|at \d+(?:st|nd|rd|th) level|you reach)\b/i;
/** What stands below such words can be an option that the player did not take. */
const CHOICE = /\b(?:choose|chosen|choice|one of the following)\b/i;

const isThere = lines => !lines.some(line => LATER.test(line));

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
