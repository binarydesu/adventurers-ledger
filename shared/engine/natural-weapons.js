// The natural weapons that stand only in the text of a trait or a feat, such as a bite, claws, horns or hooves. The data
// has no field for them. The text counts only with sentences of a fixed form: a missing attack is better than a wrong one.
import {stripTags, lc} from "../util.js";
import {attackAction} from "./attack-action.js";
import {timeOf} from "./attack-time.js";
import {
	IS_NO_STRIKE, IS_STRIKE, IS_WEAPON, OWN_ABILITY, PLAIN_NAME, STRIKES, WEAPON_DAMAGE, WORDS,
	abilitiesOf, abilityOf, fullDie, isBareStrike, laterDice, nounIn, typeBeside, weaponName,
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
/** What stands in a list below such words can be an option. */
const CHOICE = /\b(?:choose|chosen|choice|one of the following)\b/i;
/** "While raging, your claws deal": the damage has the known form behind the comma. */
const TIME_FIRST = /^(?:while|during|for|in) [^,.]{1,80}, /i;
/** A sentence about the damage of the weapon in a later paragraph, and what shows that a paragraph is about another thing. */
const OF_THE_DAMAGE = /\b(?:this|the|your) (?:damage|die|d\d{1,3})\b|\bdamage die\b/i;
const OF_ANOTHER_THING = /\b(?:saving throws?|breath|extra|additional)\b/i;
/** The books forget the period here: "to make unarmed strikes When you hit with it, ..." */
const NO_PERIOD = /(?<=[a-z]) (?=(?:When|If) you hit\b)/g;

/** Texts without these words have no natural weapon, so nobody needs to read their sentences. */
const IS_ABOUT_WEAPON = /\bunarmed (?:strike|attack)|\bnatural (?:melee )?weapon/i;

const linesOf = text => sentences(String(text).replace(NO_PERIOD, ". "));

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
function nameOf ({weapon = ""}, {name, noun, isOwn, isOneOfMany, isForATime}) {
	const words = IS_STRIKE.test(weapon) ? null : weaponName(weapon.replace(/^your /i, ""));
	if (isOneOfMany) return words;
	// "If you hit with your claws" names the weapon, and "if you hit with them" does not.
	const inText = /^your /i.test(weapon) ? words : null;
	if (!isOwn) return inText;
	if (isForATime) return noun || inText || name;
	return (PLAIN_NAME.test(name) && noun) || name;
}

/**
 * The natural weapons in the sentences of one paragraph. `before` are the sentences of the paragraphs before it: the
 * first one can say that the character has several weapons for unarmed strikes, and each of the others names one.
 * `after` are the ones that follow.
 */
function readParagraph ({name, feature, level}, lines, {before, after}) {
	if (lines.some(line => line.length > MAX_SENTENCE)) return [];
	const [isStrike, isWeapon] = [line => IS_STRIKE.test(line) && !IS_NO_STRIKE.test(line), line => IS_WEAPON.test(line)];
	const unarmed = [...before, ...lines].some(isStrike);
	const strikes = unarmed ? hitsIn(lines, STRIKES) : [];
	const hits = strikes.length || ![...before, ...lines].some(isWeapon) ? strikes : hitsIn(lines, WEAPON_DAMAGE);
	const context = {name, noun: nounIn(lines), isOwn: lines.some(isStrike) || lines.some(isWeapon), isOneOfMany: hits.length > 1};
	const found = [];
	for (const [i, hit] of hits.entries()) {
		const known = [...before, ...lines.slice(0, hit.at + 1)];
		if (!isThere(known, level)) continue;
		const next = hits[i + 1]?.at ?? lines.length;
		const later = laterDice(lines.slice(hit.at, next));
		if (!later) continue;
		const rest = [...lines.slice(next), ...after];
		const when = timeOf(known, [...lines.slice(hit.at + 1), ...after], feature);
		// The player takes an option for good only once. For a time, each of them can come.
		if (!when && known.some(line => OPTIONS.test(line))) continue;
		const isBare = isBareStrike({weapon: hit.weapon || "", line: lines[hit.at], lines, noun: context.noun});
		// A better unarmed strike is no weapon of its own, unless it is there only for a time.
		if (isBare && !when) continue;
		const shown = isBare ? name : nameOf(hit, {...context, isForATime: when !== null});
		if (!shown) continue;
		const action = attackAction(known);
		const own = unarmed ? null : lines.map(line => OWN_ABILITY.exec(line)?.groups.ability).find(Boolean);
		found.push({
			name: shown,
			die: hit.die ? fullDie(hit.die) : null,
			type: lc(hit.type || typeBeside([...lines, ...before])),
			unarmed,
			...(own ? {ability: abilityOf(own)} : abilitiesOf(hit, lines)),
			...(when ? {when} : {}),
			...(action ? {action} : {}),
			...(hit.reach ? {reach: Number(hit.reach)} : {}),
			...(hit.extraDie ? {extra: [{dice: hit.extraDie, type: lc(hit.extraType)}]} : {}),
			later: [...later, ...(hits.length === 1 ? laterParagraphs(rest) : [])],
		});
	}
	return found;
}

/** The dice of later levels in the paragraphs behind the weapon, up to the first one that is about another thing. */
function laterParagraphs (lines) {
	const end = lines.findIndex(line => OF_ANOTHER_THING.test(line));
	const about = end < 0 ? lines : lines.slice(0, end);
	return laterDice(about.filter(line => OF_THE_DAMAGE.test(line))) || [];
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
function atLevel ({later, ...weapon}, level) {
	const [reached] = later.filter(l => l.level <= level).sort((a, b) => b.level - a.level);
	return reached ? {...weapon, die: reached.die} : weapon;
}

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
