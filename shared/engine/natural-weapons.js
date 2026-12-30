// The natural weapons that stand only in the text of a trait or a feat, such as a bite, claws, horns or hooves. The data
// has no field for them. The text counts only with sentences of a fixed form: a missing attack is better than a wrong one.
import {stripTags, lc} from "../util.js";
import {attackAction} from "./attack-action.js";
import {timeOf} from "./attack-time.js";
import {plainAttack} from "./attack-words.js";
import {
	IS_NO_STRIKE, IS_STRIKE, IS_WEAPON, NAMED_ATTACK, OWN_ABILITY, OWN_REACH, PLAIN_NAME, STRIKES, WEAPON_DAMAGE, WORDS,
	abilitiesOf, abilityOf, attackNameIn, dieAtLevel, fullDie, isBareStrike, laterDice, laterParagraphs, nounIn, typeBeside, weaponName,
} from "./natural-weapon-forms.js";
import {sentences} from "./text-grants.js";

const MAX_DEPTH = 4;
const MAX_NAME = 80;
/** A longer sentence has no known form. */
const MAX_SENTENCE = 400;

/** "At 3rd level, your claws grow": the character has the weapon from this level on. */
const LATER = /\b(?:(?:beginning|starting) at|at) (?:(\d{1,2})(?:st|nd|rd|th) level|level (\d{1,2}))\b|\byou reach\b/i;
/** What stands below such words are options, and the player did not take all of them. */
const OPTIONS = /\b(?:one|two|three|four|any)\b[a-z' ]{0,60} (?:of|from) the (?:following|options)\b|\bfollowing options\b|\boptions? of your choice\b/i;
/** What stands in a list below such words can be an option. "When you choose this path" says only when the feature comes. */
const CHOICE = /\b(?<!\bwhen you )(?:choose|chosen|choice|one of the following)\b/i;
/** "While raging, your claws deal", "For the next minute your unarmed strikes deal": the damage has the known form behind the time. */
const TIME_FIRST = /^(?:while|during|for|in) [^,.]{1,80}(?:, | (?=your unarmed strikes?\b))/i;
/** The books forget the period here: "to make unarmed strikes When you hit with it, ..." */
const NO_PERIOD = /(?<=[a-z]) (?=(?:When|If) you hit\b)/g;
/** "of your choice.Your unarmed strikes deal": there is no space behind the period. */
const NO_SPACE = /(?<=[a-z])\.(?=(?:You|Your|When|If) )/g;

const isShort = line => line.length <= MAX_SENTENCE;

/** Texts without these words have no natural weapon, so nobody needs to read their sentences. */
const IS_ABOUT_WEAPON = new RegExp(`\\bunarmed (?:strike|attack)|\\bnatural (?:melee )?weapon|${NAMED_ATTACK.source}`, "i");

const linesOf = text => sentences(String(text).replace(NO_PERIOD, ". ").replace(NO_SPACE, ". ")).flatMap(line => (isShort(line) ? plainAttack(line) : [line]));

const isAboutStrike = line => IS_STRIKE.test(line) && !IS_NO_STRIKE.test(line);
const isAboutWeapon = line => IS_WEAPON.test(line) || NAMED_ATTACK.test(line);

/** Whether a character of this level has what the sentences describe. */
const isThere = (lines, level) => lines.every(line => {
	const later = LATER.exec(line);
	return !later || Number(later[1] || later[2]) <= level;
});

/**
 * What a hit deals in the sentences of a paragraph: [{at, weapon, die, type, …}], where `at` is the place of the
 * sentence. A second hit counts only when it names another weapon: "On a hit with your tail, you deal ..."
 */
function hitsIn (lines, forms) {
	const hits = [];
	for (const [at, line] of lines.entries()) {
		const words = line.replace(TIME_FIRST, "");
		const form = forms.find(expr => expr.test(words));
		if (form) hits.push({at, ...form.exec(words).groups});
	}
	const names = hits.map(({weapon}) => weaponName(String(weapon || "").replace(/^your /i, "")));
	const isOwn = (name, i) => i === 0 || (names[0] && name && names.indexOf(name) === i);
	return hits.filter((_, i) => isOwn(names[i], i));
}

/**
 * The name for a hit: the trait, or the words of the text when the trait has several weapons or a name without a meaning.
 * The name of a form such as "Shifting" says nothing about its weapon either.
 */
function nameOf ({weapon = ""}, {name, noun, attackName, isOwn, isOneOfMany, isForATime}) {
	const words = IS_STRIKE.test(weapon) ? null : weaponName(weapon.replace(/^your /i, ""));
	if (isOneOfMany) return words;
	// "If you hit with your claws" names the weapon, and "if you hit with them" does not.
	const inText = /^your /i.test(weapon) ? words : null;
	if (!isOwn) return inText;
	if (attackName && !lc(name).includes(lc(attackName))) return attackName;
	if (isForATime) return noun || inText || name;
	return (PLAIN_NAME.test(name) && noun) || name;
}

/** The weapon of one hit, or null. `next` is the place of the sentence with the next hit. `paragraph` comes from `readParagraph`. */
function weaponOf (hit, next, {name, feature, level}, paragraph) {
	const {lines, before, after, unarmed, noun, isOneOfMany} = paragraph;
	const known = [...before, ...lines.slice(0, hit.at + 1)];
	if (!isThere(known, level)) return null;
	const later = laterDice(lines.slice(hit.at, next), hit.die ? fullDie(hit.die) : null);
	if (!later) return null;
	const rest = [...lines.slice(hit.at + 1), ...after];
	const when = timeOf(known, rest, feature);
	// The player takes an option for good only once. For a time, each of them can come.
	if (!when && known.some(line => OPTIONS.test(line))) return null;
	const isBare = isBareStrike({weapon: hit.weapon || "", line: lines[hit.at], lines, noun});
	// A better unarmed strike is no weapon of its own, unless it is there only for a time.
	if (isBare && !when) return null;
	const shown = isBare ? name : nameOf(hit, {...paragraph, name, isForATime: when !== null});
	if (!shown) return null;
	const action = attackAction(known, rest);
	const reach = hit.reach || isOneOfMany ? hit.reach : lines.map(line => OWN_REACH.exec(line)?.groups.reach).find(Boolean);
	const own = unarmed ? null : lines.map(line => OWN_ABILITY.exec(line)?.groups.ability).find(Boolean);
	return {
		name: shown,
		die: hit.die ? fullDie(hit.die) : null,
		type: lc(hit.type || typeBeside([...lines, ...before])),
		unarmed,
		...(own ? {ability: abilityOf(own)} : abilitiesOf(hit, lines)),
		...(when ? {when} : {}),
		...(action ? {action} : {}),
		...(reach ? {reach: Number(reach)} : {}),
		...(hit.extraDie ? {extra: [{dice: hit.extraDie, type: lc(hit.extraType)}]} : {}),
		later: [...later, ...(isOneOfMany ? [] : laterParagraphs([...lines.slice(next), ...after]))],
	};
}

/**
 * The natural weapons in the sentences of one paragraph. `before` are the sentences of the paragraphs before it: the
 * first one can say that the character has several weapons for unarmed strikes, and each of the others names one.
 * `after` are the ones that follow.
 */
function readParagraph (named, lines, {before, after}) {
	if (!lines.every(isShort)) return [];
	const above = [...before, ...lines];
	const unarmed = above.some(isAboutStrike);
	const strikes = unarmed ? hitsIn(lines, STRIKES) : [];
	const hits = strikes.length || !above.some(isAboutWeapon) ? strikes : hitsIn(lines, WEAPON_DAMAGE);
	const isOwn = lines.some(isAboutStrike) || lines.some(isAboutWeapon);
	const paragraph = {lines, before, after, unarmed, noun: nounIn(lines), attackName: attackNameIn(lines), isOwn, isOneOfMany: hits.length > 1};
	return hits.map((hit, i) => weaponOf(hit, hits[i + 1]?.at ?? lines.length, named, paragraph)).filter(Boolean);
}

/** The entries of a list that count. `before` are the sentences above the list. */
function listItems (list, named, before) {
	if (!Array.isArray(list.items) || before.some(line => CHOICE.test(line))) return [];
	// A list of named entries can have options that the player did not take. Below a form it has what the form gives.
	const isForm = timeOf(before, [], named.feature) !== null;
	return list.items.filter(item => typeof item === "string" || (isForm && item));
}

/** `above` are the sentences that stand before this block. */
function readEntries (named, entries, above, depth) {
	if (!Array.isArray(entries) || depth > MAX_DEPTH) return [];
	const before = [...above];
	return entries.flatMap((entry, i) => {
		if (typeof entry === "string") {
			const lines = linesOf(entry);
			const after = entries.slice(i + 1).filter(next => typeof next === "string").flatMap(linesOf);
			const weapons = readParagraph(named, lines, {before, after});
			before.push(...lines);
			return weapons;
		}
		const inner = {...named, name: entry?.name || named.name};
		// An item of a list without a name is only a frame around its entries.
		if (["entries", "section", "item", undefined].includes(entry?.type)) {
			return readEntries(inner, entry?.entries || (entry?.entry ? [entry.entry] : null), before, depth + 1);
		}
		// The points of a list do not depend on each other.
		return entry.type === "list" ? listItems(entry, named, before).flatMap(item => readEntries(named, [item], before, depth + 1)) : [];
	});
}

/** The weapon with the die that it has at a level. */
const atLevel = ({later, ...weapon}, level) => ({...weapon, die: dieAtLevel(later, level) || weapon.die});

/**
 * The natural weapons of the named features at a character level:
 * [{name, die, type, ability, unarmed, orAbility?, when?, action?, reach?, extra?, feature}].
 * - `unarmed`: the character makes unarmed strikes with it.
 * - `orAbility`: it can use this one instead of `ability`.
 * - `when`: the time for which it exists (attack-time.js). Without it, the weapon is always there.
 * - `action`: "bonus" or "reaction" when only this action makes the attack (attack-action.js).
 * - `die`: null when it deals the damage of an unarmed strike, with `extra` on top.
 * - `feature`: the name of the feature with the text.
 */
export function naturalWeapons (named, level = 1) {
	const about = named.filter(({entries}) => IS_ABOUT_WEAPON.test(JSON.stringify(entries)));
	const all = about.flatMap(({name, entries}) => readEntries({name, feature: name, level}, entries, [], 0)
		.map(weapon => ({...atLevel(weapon, level), name: String(weapon.name).slice(0, MAX_NAME), feature: name})));
	const found = new Map();
	// When two features give the same weapon, the one that is always there counts.
	for (const weapon of [...all.filter(w => !w.when), ...all.filter(w => w.when)]) {
		if (!found.has(lc(weapon.name))) found.set(lc(weapon.name), weapon);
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
	const lines = texts.flatMap(entry => sentences(stripTags(entry))).filter(isShort);
	return lines.flatMap(line => [...line.matchAll(SPECIAL_ATTACK)]).map(([, weapon]) => lc(weapon));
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
