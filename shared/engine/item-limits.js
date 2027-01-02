// The fields of an item with a value that its text gives only for a time, against something or for one roll. The data has such
// a value in the same field as one that always counts. The sheet then has it as a note with its condition (sheet/moment-notes.js).
import {allTexts, sentences} from "./feature-text.js";
import {asFeature} from "./item-values.js";

/** What a bonus of a field is about in a text, for the fields that add to a number all the time. */
const NAME_OF_BONUS = {
	bonusAc: "(?:your |their |its )?(?:ac|armor class)",
	bonusSavingThrow: "[a-z, ()]{0,60}?saving throws?", bonusAbilityCheck: "[a-z, ()]{0,60}?checks?",
};
const BONUS_IN_TEXT = Object.entries(NAME_OF_BONUS).map(([field, name]) => [
	field, new RegExp(`^(.*?)\\bbonus to ((?:[a-z ]{2,30} and (?:to )?)?${name})\\b([^.,]*)`, "i"),
]);
/** Words in front of a bonus or behind it that say when it counts, or for whom. */
const ONLY_THEN = /^(?:when|whenever|if|until|during|as a reaction|while)\b(?! [^,]{2,60} (?:is in an? [a-z]+ state|is attached)\b)|\bcreatures of your choice\b|\bcreatures you chose\b/i;
const ONLY_FOR = /\b(?:against|until|for (?:the next|one|\d+|every two)|while(?! (?:(?:you(?:'re| are)? )?(?:wear|hold|wield|carry)(?:ing)?|attuned) )|when|made to)\b/i;
/** "a +1 bonus to death saving throws", "a +1 bonus to Wisdom saving throws" */
const OF_SOME = /\b(?:death|strength|dexterity|constitution|intelligence|wisdom|charisma)\b/i;
/** "+1 bonus to AC and to saving throws against spells": only the last value has the condition. */
const NEXT_BONUS = /^ and (?:to )?[a-z]/i;

/** "if you are wearing no armor and using no shield": the sheet knows what a character wears. */
const WITHOUT_ARMOR = /(?:\bno armor|(?:\bnot|n't|\bnever) wear(?:ing)? (?:any )?armor|\bwithout armor)\b/i;
const WITHOUT_SHIELD = /\b(?:no|or|nor|a) shield\b/i;
/** "if you aren't using a shield": armor does not matter. */
const ONLY_WITHOUT_SHIELD = /(?:\bno shield|(?:\bnot|n't|\bnever) (?:us|wield|hold|wear)(?:e|ing)? (?:a|any) shield|\bwithout (?:a|any) shield)\b/i;
/** "the scale becomes a +1 shield, which you or another creature can use": the bonus is the one of another item. */
const MAKES_SHIELD = /\bbecomes an? \+\d (?:magic )?shield\b/i;

/** "This bonus is in addition to the shield's normal bonus to AC." */
const NORMAL_BONUS = /\bthis (?:bonus|is)\b[^.]*\bin addition to\b[^.]*\bnormal bonus\b/i;

/** Chance says what such an item gives: a card of a deck, or a row of a table for a roll. */
const BY_CHANCE = /\broll(?:s|ing)?\b[^.]*\btable\b|\bdraw(?:s|n|ing)? (?:a|an|one|this) (?:[a-z]+ )?card\b/i;
const isByChance = item => allTexts(item.entries).some(text => BY_CHANCE.test(text));

/** The sentences of an item about a bonus, as matches of its form. Lines of a table come only when no other sentence has it. */
function sentencesAbout (item, form) {
	const outside = JSON.parse(JSON.stringify(item.entries, (_, value) => (value?.type === "table" ? null : value)));
	const linesIn = entries => allTexts(asFeature(entries, false)).flatMap(sentences)
		.map(line => (NORMAL_BONUS.test(line) ? null : form.exec(line))).filter(Boolean);
	const found = linesIn(outside);
	return found.length ? found : linesIn(item.entries).map(match => Object.assign(match, {isInTable: isByChance(item)}));
}

const GIVES_SPEED = /\b(?:(?:fly(?:ing)?|climb(?:ing)?|swim(?:ming)?|burrow(?:ing)?|walk(?:ing)?) speed|speed)\b/i;
/** Words for a use of the item in the lines up to the speed, and for the end of it. */
const WHEN_USED = /\b(?:use|take)s? (?:an?|your) (?:bonus |magic )?action\b|\bfor (?:the duration|\d+ (?:hours?|minutes?))\b|\buntil you land\b|\bwhile (?:in \w+ form|you blow)\b/i;
/** "can double its speed", "You can use your burrowing speed to ..." */
const ONLY_NAMES_SPEED = /\buse (?:your|this) [a-z]+ speed\b|\busing this speed\b|\b(?:its|their) [a-z ]*speed\b/i;

/**
 * Whether the only texts of an item about a speed give it for a time, or to the one who draws a card. A drink counts while the
 * player has it in use, so the time does not matter there.
 */
function isSpeedLimited (item) {
	if (!item.modifySpeed || /^P(?:\||$)/.test(item.type || "")) return false;
	const outside = JSON.parse(JSON.stringify(item.entries, (_, value) => (value?.type === "table" ? null : value)));
	const limits = allTexts(outside).flatMap(text => {
		const lines = sentences(text);
		const at = lines.findIndex(line => GIVES_SPEED.test(line) && !ONLY_NAMES_SPEED.test(line));
		return at < 0 ? [] : [WHEN_USED.test(lines.slice(0, at + 1).join(" "))];
	});
	if (limits.length && !/^deck\b/i.test(item.name)) return limits.every(Boolean);
	return isByChance(item) && allTexts(item.entries).some(text => GIVES_SPEED.test(text));
}

/** "Once the ring has 50 marks, your Dexterity ability score increases by 2": only the player knows when. */
const SCORE_AFTER_COUNT = /^once (?:the|this) [a-z' -]{3,40} has \d+ [^,.]{3,40}, your [a-z]+ (?:ability )?score\b/i;
const isScoreLater = ({ability, entries}) => Boolean(ability) && allTexts(entries).flatMap(sentences).some(line => SCORE_AFTER_COUNT.test(line));
/** Whether an item that is no shield turns something into one. */
export const makesShield = ({type, entries}) => !/^S(?:\||$)/.test(type || "") && allTexts(entries).flatMap(sentences).some(line => MAKES_SHIELD.test(line));
const isBonusOfShield = (item, form) => Boolean(item.bonusAc) && makesShield(item) && !sentencesAbout(item, form).length;

const lasting = new WeakMap();

/**
 * The item without the bonuses that its text gives only for a time, against something or for one roll. The data has them in the
 * same fields as the ones that always count: an Arrow-Catching Shield has +2, and only against ranged attacks.
 */
export function withLastingBonuses (item) {
	const fields = BONUS_IN_TEXT.filter(([field]) => item[field]);
	if (!(fields.length || item.modifySpeed || item.ability) || !Array.isArray(item.entries)) return item;
	if (lasting.has(item)) return lasting.get(item);
	const isLimited = ({isInTable, 1: before, 2: name, 3: behind, input}) => isInTable
		|| (!WITHOUT_ARMOR.test(input) && (ONLY_THEN.test(before) || OF_SOME.test(name) || (ONLY_FOR.test(behind) && !NEXT_BONUS.test(behind))));
	const limited = fields.filter(([, form]) => {
		const found = sentencesAbout(item, form);
		return found.length > 0 && found.every(isLimited);
	});
	const names = [
		...limited.map(([field]) => field), ...(isSpeedLimited(item) ? ["modifySpeed"] : []), ...(isScoreLater(item) ? ["ability"] : []),
		...(isBonusOfShield(item, BONUS_IN_TEXT[0][1]) ? ["bonusAc"] : []),
	];
	const result = names.length ? {...item, ...Object.fromEntries(names.map(name => [name, undefined]))} : item;
	lasting.set(item, result);
	return result;
}

/** What a character must not wear for the bonus of an item to the armor class: {armor, shield}, or null. */
export function forbiddenForBonus (item) {
	if (!item.bonusAc || !Array.isArray(item.entries)) return null;
	const found = sentencesAbout(item, BONUS_IN_TEXT[0][1]).map(({input}) => input);
	if (!found.length) return null;
	if (found.every(line => ONLY_WITHOUT_SHIELD.test(line) && !WITHOUT_ARMOR.test(line))) return {armor: false, shield: true};
	if (!found.every(line => WITHOUT_ARMOR.test(line))) return null;
	return {armor: true, shield: found.every(line => WITHOUT_SHIELD.test(line))};
}
