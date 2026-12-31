// Which attacks of the sheet the words for a weapon mean: "a light melee weapon", "your bite or claw", "the same weapon".
// attack-sentence.js finds these words in the text. Words that are not clear mean no attack.
import {lc} from "../util.js";
import {ruleFor} from "./rule-differences.js";

/** The words of the rules, with the codes of the data. */
const PROPERTY_CODES = {finesse: "F", light: "L", thrown: "T", reach: "R", heavy: "H", "two-handed": "2H", loading: "LD", reload: "RLD", versatile: "V"};
const PROPERTY_WORD = "(?:finesse|light|thrown|reach|heavy|two-handed|loading|reload|versatile)";
/** "a weapon you are holding", "a weapon that you're proficient with" */
const HELD = "(?: (?:that )?(?:you are|you're) (?:holding|wielding|proficient with))?";
/** "a weapon that has the light property", "weapons that have thrown", "a weapon with the light or finesse property" */
const PROPERTY = `(?: (?:that has|that have|with) (?:the )?(?<property>${PROPERTY_WORD}(?: or ${PROPERTY_WORD})?)(?: propert(?:y|ies))?)?`;
/** "a weapon that isn't two-handed", "a weapon that lacks the two-handed property" */
const ONE_HAND = "(?<oneHand> that (?:isn't|is not|lacks|doesn't have|does not have) (?:the )?two-handed(?: property)?)?";
/** "a weapon", "a light melee weapon", "the melee weapon you are holding", "a one-handed weapon or an unarmed strike" */
const ANY_WEAPON = new RegExp(
	`^(?:(?:an?|any|one|your|the) )?(?:(?<adjective>${PROPERTY_WORD}(?: or ${PROPERTY_WORD})?|one-handed|simple) )?(?:(?<kind>melee|ranged) )?weapons?`
	+ `${HELD}${PROPERTY}${ONE_HAND}(?<strike> or (?:an )?unarmed strike)?$`,
);
/** "a monk weapon or an unarmed strike", "an unarmed strike or a weapon", "a weapon or an unarmed strike using your bite" */
const WEAPON_OR_STRIKE = [
	/^an? (?:(?<kind>melee|ranged) )?(?:(?<group>[a-z]+) )?weapon or (?:an )?unarmed strike(?: using your (?<limb>[a-z ]{1,40}))?$/,
	/^(?:an )?unarmed strike or (?:an? )?(?:(?<group>[a-z]+) )?weapon$/,
];
/** "with the same weapon", "with the opposite end of the weapon" */
const SAME_WEAPON = /^(?:the same|that|that same) weapon$|^the opposite (?<end>end) of (?:the|that|your) weapon$/;
/** "wielding a reach weapon", "with a ranged weapon that doesn't have two-handed": what the text says about "that weapon". */
const FIRST_WEAPON = /\b(?:with|using|have|wield|wielding|hold|holding) (an? (?:[a-z-]+ (?:or [a-z-]+ )?){0,2}weapon(?: (?:that|with(?! both hands))\b(?:[^,.;:()]*?\bproperty\b|[^,.;:()]*))?)/g;
/** "a weapon integrated that has": a word between the weapon and its property */
const INTEGRATED = /(?<=\bweapon) [a-z]+ed(?= that has\b)/g;
/** "a weapon that has the heavy and reach properties" */
const LONG_WEAPON = /\bthe heavy and reach properties\b/;
/** In the text of an item: "with it", "with this magic weapon" */
const THIS_ITEM = /^(?:it|(?:this|the) (?:magic )?[a-z' -]{1,40})$/;
/** "your bite", "the second blade", "either your bite or claw", "a loaded pistol": the names of attacks or of weapons */
const NAMED = new RegExp(`^(?:either )?(?:the|your|an?) (?:second |loaded )?(?<name>[a-z' -]{1,40}?)${HELD}$`);
/** "an attack with natural weapons" */
const NATURAL_WEAPON = /^natural(?: melee)? weapons?$/;

const singular = name => lc(name).replace(/(?<=[a-z]{2})s$/, "");
const isSame = (a, b) => singular(a) === singular(b) || singular(a).endsWith(` ${singular(b)}`);

/** Whether an attack is "melee" or "ranged". Every attack is of the kind "melee or ranged", and of no kind (null). */
const ofKind = kind => attack => {
	if (kind === "melee") return attack.reach != null;
	if (kind === "ranged") return attack.range != null;
	return true;
};
/** The unarmed strike, and natural weapons that count as one. */
const isStrike = attack => attack.unarmed || attack.asStrike;

/** Whether the words name a property: "a light weapon", "a weapon with the finesse property" */
export function hasProperty (words) {
	const {adjective, property} = ANY_WEAPON.exec(words || "")?.groups || {};
	return Boolean(adjective || property);
}

/**
 * "Attack with a quarterstaff, a spear, or a weapon that has the heavy and reach properties", and later "with the same
 * weapon": only the weapons of this list, when there is one. A weapon with two ends is always one of a list, which can
 * stand in another sentence.
 */
function ofSameWeapon (weapons, words, line, {texts, namesOf, isWeaponName}) {
	const {end} = SAME_WEAPON.exec(words).groups;
	const wordsOf = text => text.split(/[^a-z']+/);
	const isList = LONG_WEAPON.test(line) || wordsOf(line).some(word => isWeaponName(word) || isWeaponName(singular(word)));
	if (!isList && !end) return weapons;
	const list = isList ? line : texts.flat().join(" ");
	const isInList = name => new RegExp(`\\b${name.replace(/[^a-z' -]/g, ".")}s?\\b`).test(list);
	const isLong = attack => ["H", "R"].every(code => attack.properties.includes(code));
	return weapons.filter(attack => namesOf(attack).some(isInList) || (LONG_WEAPON.test(list) && isLong(attack)));
}

/** The groups of ANY_WEAPON for the weapon that the text names before "that weapon", if they say more than "a weapon", or null. */
function firstWeapon (texts) {
	const lines = texts.flat().map(text => text.replace(INTEGRATED, ""));
	const phrases = lines.flatMap(text => [...text.matchAll(FIRST_WEAPON)]).map(([, words]) => ANY_WEAPON.exec(words)?.groups);
	return phrases.find(groups => groups && (groups.adjective || groups.property || groups.oneHand || groups.kind)) || null;
}

/** The attacks with a name of the text: "bite", "bite or claw". "Claws" also means "Sharp Claws". */
function ofNames (attacks, words, {namesOf}) {
	if (NATURAL_WEAPON.test(words)) return attacks.filter(attack => attack.natural);
	const names = words.split(/ or (?:your |an? )?/);
	return attacks.filter(attack => [attack.name, ...namesOf(attack)].some(own => names.some(name => isSame(own, name))));
}

/** The weapons, and for "or an unarmed strike" the strikes, that fit the groups of ANY_WEAPON. */
function ofRules (attacks, {adjective, property, kind, oneHand, strike}, {isSimple}) {
	const isOneHanded = oneHand || adjective === "one-handed";
	const codes = [property, adjective].flatMap(words => (words || "").split(" or ")).map(word => PROPERTY_CODES[word]).filter(Boolean);
	const fits = attack => (!codes.length || codes.some(code => attack.properties.includes(code)))
		&& (!isOneHanded || !attack.properties.includes("2H"))
		&& (adjective !== "simple" || isSimple(attack));
	// "A ranged weapon" is no dagger, but "a ranged weapon attack" can be one.
	const isOfKind = attack => ofKind(kind)(attack) && (kind !== "ranged" || attack.reach == null);
	return attacks.filter(isOfKind).filter(attack => (isStrike(attack) ? strike : fits(attack)));
}

/** "A monk weapon or an unarmed strike". Of a group that the sheet does not know, only the unarmed strike is certain. */
function ofWeaponOrStrike (attacks, {kind, group, limb}, facts) {
	const strikes = attacks.filter(isStrike);
	// "An unarmed strike or natural weapon" means the body only.
	if (group === "natural") return attacks.filter(attack => isStrike(attack) || attack.natural).filter(ofKind(kind));
	const isInGroup = attack => !group || (group === "monk" && attack.monk) || (group === "simple" && facts.isSimple(attack));
	const weapons = attacks.filter(attack => !isStrike(attack) && isInGroup(attack));
	const all = [...weapons, ...(limb ? ofNames(strikes, limb, facts) : strikes)];
	return all.filter(ofKind(kind));
}

/** In the rules of 2024, a weapon attack is an attack with a weapon. In 2014, an unarmed strike can be one too. */
function ofWeaponAttack (attacks, orStrike, facts) {
	if (ruleFor(facts.ruleset, "strikeIsWeaponAttack") || orStrike === "unarmed strike") return attacks;
	const strikes = orStrike ? ofNames(attacks.filter(isStrike), orStrike, facts) : [];
	return attacks.filter(attack => !isStrike(attack) || strikes.includes(attack));
}

/**
 * The attacks that a sentence allows. `known` has the attacks of the sheet, `namesOf(attack)` gives the names of its
 * weapon, `isSimple(attack)` says whether it is a simple weapon, and `isWeaponName` whether a word is the name of a
 * weapon in the data.
 */
export function allowedAttacks ({line, kind, strike, ofWeapon, orStrike, words}, facts) {
	const {known, itemId} = facts;
	const usual = known.filter(a => !a.isOption);
	const name = NAMED.exec(words || "")?.groups.name;
	if (strike) {
		// The unarmed strike comes first, because the first attack is the one that the row shows.
		const strikes = [...usual.filter(a => a.unarmed), ...usual.filter(a => a.asStrike)];
		return words ? ofNames(strikes, name || words, facts) : strikes;
	}
	const fitting = usual.filter(ofKind(kind));
	if (!words) return ofWeapon ? ofWeaponAttack(fitting, orStrike, facts) : fitting;
	// In the text of an item, "the weapon" is this item.
	const isItem = itemId && THIS_ITEM.test(words);
	const any = isItem ? null : ANY_WEAPON.exec(words)?.groups;
	if (any) return ofRules(fitting, any, facts);
	const both = WEAPON_OR_STRIKE.map(form => form.exec(words)?.groups).find(Boolean);
	if (both) return ofWeaponOrStrike(fitting, both, facts);
	const weapons = fitting.filter(a => !isStrike(a));
	if (SAME_WEAPON.test(words)) {
		const first = firstWeapon([line, ...facts.texts]);
		const usualKind = first?.kind || (/\branged (?:weapon )?attack\b/.test(line) ? "ranged" : "melee");
		const same = ofSameWeapon(weapons.filter(ofKind(kind || usualKind)), words, line, facts);
		return first ? ofRules(same, first, facts) : same;
	}
	if (isItem) return weapons.filter(a => a.id === itemId);
	return name ? ofNames(fitting, name, facts) : [];
}
