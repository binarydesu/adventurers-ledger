// The attacks that a feature creates and that no item of the inventory has: a blade of psychic energy, the weapon of an
// armor model, claws during a rage, a bolt of light. They stand only in the text. The module reads sentences of a fixed
// form, like natural-weapons.js, and never the name of a feature.
import {ABILITY as ABILITIES, abilityOf} from "./ability-words.js";
import {attackAction} from "./attack-action.js";
import {isLimited, OF_ANOTHER, wordsBehind} from "./attack-limits.js";
import {reachIn} from "./attack-reach.js";
import {timeOf} from "./attack-time.js";
import {DIE, TYPE} from "./damage-words.js";
import {blocksOf, findForm, READING} from "./feature-text.js";
import {fullDie, laterDice} from "./level-dice.js";
import {PICKED_ONCE} from "./pick-words.js";
import {readSpellAttack, upgradedDie} from "./spell-attacks.js";
import {lc} from "../util.js";

const MAX_NAME = 80;
const MAX_WEAPONS = 12;

const ABILITY = `(?<ability>${ABILITIES})`;

// "It counts as a simple melee weapon for you", "This magic blade is a simple melee weapon with the finesse property."
const KIND = /\b(?:counts? as|considered|is|are|as) an? (?<category>simple|martial) (?<reach>melee|ranged) weapons?\b/i;
const DAMAGE = [
	// "It deals 1d8 lightning damage on a hit"
	new RegExp(`\\b(?:deals?|does|dealing) ${DIE} ${TYPE} damage\\b`, "i"),
	// "It deals force damage equal to 1d6 plus the ability modifier"
	new RegExp(`\\bdeals? ${TYPE} damage equal to ${DIE} (?:\\+|plus) (?:the ability|your [a-z ]{1,40}) modifier\\b`, "i"),
];
/** "You can add your Intelligence modifier, instead of Strength or Dexterity, to the attack and damage rolls." */
const OWN_ABILITY = [
	// "You use your Charisma instead of your Strength for attack and damage rolls"
	new RegExp(`\\byou (?<can>can )?(?:add|use) your ${ABILITY}(?: modifier)?\\b[^.]{0,80}\\b(?:attack and damage|attack rolls and damage) rolls\\b`, "i"),
	// "you deal bludgeoning damage equal to 1d10 + your Strength or Intelligence modifier"
	new RegExp(`\\b(?<can>you) deals? ${TYPE} damage equal to ${DIE} (?:\\+|plus) your strength or ${ABILITY} modifier\\b`, "i"),
];
/** "you can choose one of the following weapon properties to add": what stands there is not all on the weapon. */
const PICKS_PROPERTY = /\bchoose (?:one|two|an?)\b[^.]*\bpropert(?:y|ies)\b/i;
/** "a melee weapon with which you are proficient", "a simple melee weapon for you" */
const IS_PROFICIENT = /\b(?:with which you are|you are|you're|you have) proficien(?:t|cy)\b|\bweapon for you\b|\bfor you, /i;
/** The properties in the words of the rules, with their codes in the data. */
const PROPERTIES = new Map([["finesse", "F"], ["light", "L"], ["thrown", "T"], ["reach", "R"], ["heavy", "H"], ["two-handed", "2H"]]);
// "with the finesse, light, and thrown (range 20/60) properties"
const PROPERTY = `(?:${[...PROPERTIES.keys()].join("|")})\\b(?: \\([^)]{1,30}\\))?`;
const HAS_PROPERTIES = new RegExp(`\\b(?:with|has|have|and) the (${PROPERTY}(?:(?:, and |, | and )${PROPERTY}){0,5}),? (?:propert(?:y|ies)|traits?)\\b`, "i");
const RANGE = [
	// "a normal range of 60 feet and a long range of 120 feet"
	/\bnormal range of (\d{1,4}) feet(?:[^.]{0,20}\blong range of (\d{1,4}) feet)?/i,
	// "a range of 60/120"
	/\brange (?:of )?(\d{1,4})\/(\d{1,4})\b/i,
	// "thrown (range 20/60)"
	/\bthrown \((?:range )?(\d{1,4})\/(\d{1,4})/i,
];

// "The special attack is a ranged spell attack with a range of 30 feet."
const SPECIAL = /\bspecial attack is an? (?<reach>melee|ranged) (?<kind>spell|weapon) attack with an? (?:range|reach) of (?<feet>\d{1,3}) feet\b/i;
// "You can add your Wisdom modifier to its attack and damage rolls."
const SPECIAL_ABILITY = new RegExp(`\\byou (?<can>can )?add your ${ABILITY} modifier to (?:its|the) attack and damage rolls\\b`, "i");
// "Its damage is radiant, and its damage die is a d4."
const SPECIAL_DAMAGE = new RegExp(`\\bits damage is ${TYPE}, and its damage die is an? ${DIE}\\b`, "i");
// "This die changes as you gain monk levels, as shown in the Martial Arts column."
const GROWS_WITH_CLASS = /\bthis die changes as you gain [a-z]+ levels, as shown in the ([a-z ]{1,40}) column\b/i;

// "The unarmed strikes you make with the arms can use your Wisdom modifier in place of …, and their damage type is force."
const LIMBS = new RegExp(
	`\\bunarmed strikes you make with (?:the|these|your) [a-z' ]{1,40} (?<can>can )?use your ${ABILITY} modifier`
	+ ` in place of your strength or dexterity modifier for the attack and damage rolls, and their damage type is ${TYPE}\\b`, "i",
);
// "Your reach for it is 5 feet greater than normal."
const LONGER_REACH = /\byour reach for it is (\d{1,2}) feet greater than normal\b/i;

/** The player can choose again and again, so all options count. */
const PICK_AGAIN = /\b(?:each|every) time\b|\bwhenever\b/i;

const readAbility = (lines, exprs = OWN_ABILITY) => {
	const {ability, can} = findForm(lines, exprs)?.groups || {};
	return ability ? {ability: abilityOf(ability), optional: Boolean(can)} : null;
};

/** The sentences of a block up to the one that has a form of `exprs`, with the sentences above it. */
const until = ({lines, above}, exprs) => [...above, ...lines.slice(0, lines.findIndex(line => exprs.some(expr => expr.test(line))) + 1)];

/** The sentences that say how the character gets the weapon of a block. */
const wordsBefore = (block, {special, limbs}) => {
	if (special?.isFromText) return [...block.above, ...block.lines.slice(0, special.at + 1)];
	if (special) return until(block, [SPECIAL]);
	return until(block, limbs ? [LIMBS] : DAMAGE);
};

/** The codes of the properties that the sentences of a weapon name. */
function propertiesIn (lines) {
	const text = lines.join(" ");
	const words = HAS_PROPERTIES.exec(text)?.[1] || "";
	const codes = [...PROPERTIES].filter(([word]) => new RegExp(`\\b${word}\\b`, "i").test(words)).map(([, code]) => code);
	const isLong = /\breach of 10 feet\b/i.test(text) && !codes.includes("R");
	return isLong ? [...codes, "R"] : codes;
}

/** The range as the data has it: "60/120", or "60" for a weapon without a long range. Undefined for a melee weapon. */
function rangeIn (lines) {
	const [, normal, long] = findForm(lines.filter(line => !PICKS_PROPERTY.test(line)), RANGE) || [];
	return long ? `${normal}/${long}` : normal;
}

/** Another die in the text of the weapon, such as the one of a healing, says nothing about its damage. */
const IS_ABOUT_DAMAGE = /\b(?:damage|die|dice)\b/i;

/** The dice of later levels in the sentences from the damage on, or null when they are not clear. */
function laterIn (lines, die, name) {
	const at = lines.findIndex(line => DAMAGE.some(form => form.test(line)));
	const isAbout = line => IS_ABOUT_DAMAGE.test(line) || lc(line).includes(lc(name));
	return laterDice(lines.slice(at).filter(isAbout), die);
}

/** The kind and the damage of the weapon of a block: {kind, damage, isLimited}, or null for a block without a weapon. */
function weaponIn ({lines, above}) {
	const kind = findForm(lines, [KIND]) || findForm(above, [KIND]);
	const damage = kind && findForm(lines, DAMAGE);
	return damage ? {kind: kind.groups, damage: damage.groups, isLimited: isLimited(wordsBehind(damage))} : null;
}

/** The weapon of a block as an item of the data, with the ability that its text gives, or null. */
function readWeapon (block, shared) {
	const {name, lines, above} = block;
	const weapon = weaponIn(block);
	if (!weapon || weapon.isLimited) return null;
	const {kind, damage} = weapon;
	const later = laterIn(lines, fullDie(damage.die), name);
	if (!later) return null;
	const range = rangeIn(lines);
	const reach = reachIn(lines);
	return {
		item: {
			name,
			type: lc(kind.reach) === "ranged" ? "R" : "M",
			weaponCategory: lc(kind.category),
			dmg1: fullDie(damage.die),
			dmgType: lc(damage.type),
			property: propertiesIn(lines),
			...(range ? {range} : {}),
			// The property "reach" stands for 10 feet.
			...(reach > 10 ? {reach} : {}),
		},
		later,
		own: readAbility([...above, ...lines]) || shared,
		proficient: IS_PROFICIENT.test([...above, ...lines].join(" ")),
	};
}

/** An attack that is no weapon, such as a bolt of light, or null. */
function readSpecial ({name, lines}) {
	const special = findForm(lines, [SPECIAL])?.groups;
	const damage = findForm(lines, [SPECIAL_DAMAGE])?.groups;
	const own = readAbility(lines, [SPECIAL_ABILITY]);
	const later = damage && laterDice(lines.filter(line => IS_ABOUT_DAMAGE.test(line) && !GROWS_WITH_CLASS.test(line)), fullDie(damage.die));
	if (!special || !later || !own) return null;
	return {
		special: {
			name,
			ability: own.ability,
			die: fullDie(damage.die),
			type: lc(damage.type),
			column: findForm(lines, [GROWS_WITH_CLASS])?.[1] || null,
			later,
			isRanged: lc(special.reach) === "ranged",
			isSpell: lc(special.kind) === "spell",
			feet: Number(special.feet),
		},
	};
}

/** A spell attack that the text describes, or null. */
function readSpell ({name, lines, above}, feature) {
	const attack = readSpellAttack(lines, above);
	if (!attack) return null;
	// "3 Charges" is the price and no name.
	return {special: {name: /^\d/.test(name) ? feature : name, isFromText: true, column: null, ...attack}};
}

/** Unarmed strikes in another form, such as the ones with spectral arms, or null. */
function readLimbs ({name, lines}) {
	const limbs = findForm(lines, [LIMBS])?.groups;
	if (!limbs) return null;
	return {limbs: {name, ability: abilityOf(limbs.ability), type: lc(limbs.type), reach: Number(findForm(lines, [LONGER_REACH])?.[1] || 0)}};
}

/** The attack with the die that a later feature gives it. `named` are all features of the character. */
function withUpgrade (weapon, named) {
	const {item, special} = weapon;
	if (!item && !special) return weapon;
	const blocks = named.filter(({entries}) => Array.isArray(entries)).flatMap(({name, entries}) => blocksOf(name, entries, READING.weapons));
	const lines = blocks.flatMap(block => block.lines);
	if (special) return {...weapon, special: {...special, die: upgradedDie(special.name, special.die, lines)}};
	const dmg1 = upgradedDie(item.name, item.dmg1, lines);
	// An entry of the data stays the same object.
	return dmg1 === item.dmg1 ? weapon : {...weapon, item: {...item, dmg1}};
}

/** The weapon that a text shows as the entry of an item. The text says that the character attacks with it. */
function itemWeapon ({items, lines}, findItem) {
	if (!/\bmake (?:the|an) attack with\b/i.test(lines.join(" "))) return null;
	const item = items.map(({name, source}) => findItem(name, source)).find(it => it?.dmg1 && it.weaponCategory);
	return item ? {item, own: null, proficient: false, known: true} : null;
}

/** The ability for a weapon can stand in the feature that has the weapon as an option: "When you attack with that weapon, …" */
function sharedAbility ({classKey, feature}, named) {
	if (!feature?.nested || !classKey) return null;
	const isParent = n => n.classKey === classKey && !n.feature?.nested && /special weapon/i.test(JSON.stringify(n.entries ?? ""));
	const parent = named.find(isParent);
	return parent ? readAbility(blocksOf(parent.name, parent.entries, READING.weapons).flatMap(b => b.lines)) : null;
}

const isOfAnother = block => OF_ANOTHER.test(block.lines.join(" "));

/** The names of the features that create a weapon whose damage counts only under a condition. `featureWeapons` leaves it out. */
export function limitedCreations (named) {
	const isLeftOut = block => !isOfAnother(block) && weaponIn(block)?.isLimited;
	return named.filter(({name, entries}) => Array.isArray(entries) && blocksOf(name, entries, READING.weapons).some(isLeftOut)).map(({name}) => name);
}

/** The class whose list has an optional feature, as {optionOf}. An option can open a list of its own. */
function optionOf ({feature}) {
	let origin = feature?.origin;
	while (origin?.from && !origin.classKey) origin = origin.from;
	return feature?.origin?.type === "optionalfeature" && origin.classKey ? {optionOf: origin.classKey} : {};
}

/** The key of the class that gives a named feature, also through its list of optional features, or undefined. */
export const classKeyOf = named => named.classKey || optionOf(named).optionOf;

/**
 * The attacks that the texts of the named features give: [{feature, classKey, …}] with one of these:
 * - `item`: a weapon in the form of the data, with `own` {ability, optional} or null, `proficient`, `later` with the dice
 *   of later levels, and `known` for an entry of the data
 * - `special`: an attack that is no weapon, such as a spell attack (spell-attacks.js, with `isFromText`)
 * - `limbs`: unarmed strikes in another form
 * An optional feature has the class of its list in `optionOf`.
 * A weapon that exists only for a time counts, and `when` says for which one (attack-time.js). `action` is there when only a
 * bonus action or a reaction makes the attack. `findItem(name, source)` gives an entry of the data. `all` are
 * all features of the character, because a later one can give an attack a better die.
 */
export function featureWeapons (named, findItem, all = named) {
	const found = [];
	const seen = new Set();
	for (const one of named) {
		if (!Array.isArray(one.entries)) continue;
		const shared = sharedAbility(one, named);
		for (const block of blocksOf(one.name, one.entries, READING.weapons)) {
			const isOption = block.above.some(line => PICKED_ONCE.test(line)) && !block.above.some(line => PICK_AGAIN.test(line));
			if (isOption || isOfAnother(block)) continue;
			const weapon = itemWeapon(block, findItem) || readSpecial(block) || readLimbs(block) || readWeapon(block, shared)
				|| readSpell(block, one.name);
			const name = String((weapon?.item || weapon?.special || weapon?.limbs)?.name || "").slice(0, MAX_NAME);
			if (!name || seen.has(lc(name)) || found.length >= MAX_WEAPONS) continue;
			seen.add(lc(name));
			const feature = one.of || one.name;
			const before = wordsBefore(block, weapon);
			const when = timeOf(before, block.lines.filter(line => !before.includes(line)), feature);
			// The row of the feature shows a spell attack, also one that takes an action.
			const action = weapon.special?.action || attackAction([...before, ...block.lines]);
			const times = {...(when ? {when} : {}), ...(action ? {action} : {})};
			found.push({...withUpgrade(weapon, all), name, feature, classKey: one.classKey, ...optionOf(one), ...times});
		}
	}
	return found;
}
