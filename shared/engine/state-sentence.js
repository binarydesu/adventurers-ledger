// What a sentence gives in a state: values, changed rolls, or a pick of the player.
import {ABILITY, abilityOf} from "./ability-words.js";
import {sentenceValues} from "./sentence-values.js";
import {pickedValues} from "./state-picks.js";
import {criticalRuleOf} from "./text-criticals.js";
import {DEPENDS, GRANTING, NEXT_PART, isAboutOthers, withYou} from "./state-words.js";
import {concentrationBonus} from "./text-concentration.js";
import {advantageOf, rollsOf} from "./text-rolls.js";
import {weaponAbility} from "./weapon-ability.js";
import {lc} from "../util.js";

/** "You gain a bonus to damage rolls against the cursed target. The bonus equals your proficiency bonus." is one value. */
const BONUS_EQUALS = /\b(you gain a bonus to [^.]{3,120})\. The bonus equals (your [^.]{3,60})\./gi;
/** "In addition, your connection to nature gives you a bonus to your Intelligence (Arcana or Nature) checks. The bonus equals …" */
const GIVES_BONUS = /(?:\bin addition, )?\byour [a-z ]{3,40} gives you (a bonus to [^.]{3,120}\. The bonus equals your )/gi;
/** "You gain a +1 bonus to AC, as your skin hardens. This bonus increases to +2 when you reach Ranger level 11." is one value too. */
const LOOKS = "(?:,? as (?!long\\b|if\\b|though\\b)[^.]{3,120})?";
const BONUS_GROWS = new RegExp(`\\b(you gain a \\+\\d bonus to (?:your )?(?:AC|Armor Class))${LOOKS}\\. `
	+ "This bonus increases to (\\+\\d) when you reach ([a-z' -]{3,30}) level (\\d+)\\.", "gi");
/** "You also gain resistance to all damage when you teleport using this trait. The resistance lasts until the start of your next turn." */
const DEFENSE_LASTS = new RegExp("\\byou (?:also )?gain (resistance|immunity) to ([^.,]{3,60}?) when(?:ever)? you [^.,]{3,60}\\. "
	+ "The \\1 lasts until ([^.,]{3,60})\\.", "gi");
/** The amount of a bonus stands in the sentence after it. */
export const withAmount = text => text.replace(GIVES_BONUS, "You gain $1").replace(BONUS_EQUALS, "$1 equal to $2.");
export const inOneSentence = text => withAmount(text.replace(DEFENSE_LASTS, "you gain $1 to $2 until $3."))
	.replace(BONUS_GROWS, "$1, or $2 at $3 level $4.");

const THE_TARGET = "(?:the|your) (?:[a-z]+ )?(?:target|creature|foe|enemy|quarry)";
/** What counts only against the target of the state. The player switches the state off for another target. */
const DAMAGE_TO_TARGET = new RegExp(`^you gain a bonus to damage rolls against ${THE_TARGET} equal to your proficiency bonus$`, "i");
const CRITICAL_AT_TARGET = new RegExp(`^any attack rolls? you make against ${THE_TARGET} (?:is|are) (?:a )?critical hits?`
	+ " on a roll of (18|19) or 20(?: on the d20)?$", "i");
const FASTER_THAN_WALK = /^you (?:have|gain) an? (climb|swim|fly)(?:m?ing)? speed equal to twice your (?:walking )?speed$/i;
const SAVE_PROFICIENCY = new RegExp(`^you (?:have|gain) proficiency in (${ABILITY}) saving throws(?: and one of the following benefits\\b.*)?$`, "i");
/** "Darkvision with a range of 60 feet or increases the range of its Darkvision by 60 feet" */
const WIDER_DARKVISION = /^you gain darkvision with a range of (\d+) feet or increases the range of its darkvision by (\d+) feet$/i;
/** "Your Strength and Constitution scores both increase by 2 until the effects wear off", for a drink. A score of its own has its maximum elsewhere. */
const SCORES = new RegExp(`^your (${ABILITY})(?: and (${ABILITY}))?(?: ability)? scores? (?:both |each )?`
	+ `increases? by (\\d)(?: (?:until|for) [^.]{3,60})?$`, "i");
/** "Your only method of movement is a flying speed of 10 feet": no other speed is left. */
const ONLY_SPEED = /^your only method of movement is an? (climb|swim|fly|burrow)(?:m?ing)? speed of (\d+) feet(?:,? and (?:you|it) can hover)?$/i;
/** [form, match => values] */
const ONLY_IN_STATES = [
	[ONLY_SPEED, ([, mode, feet]) => ({speeds: [{mode: lc(mode), feet: Number(feet)}], rules: [{onlySpeed: {mode: lc(mode), feet: Number(feet)}}]})],
	[DAMAGE_TO_TARGET, () => ({changes: [{target: "damage", by: "pb"}]})],
	[CRITICAL_AT_TARGET, ([, roll]) => ({rules: [{criticalFrom: Number(roll)}]})],
	[FASTER_THAN_WALK, ([, mode]) => ({speeds: [{mode: lc(mode), feet: null, times: 2}]})],
	[WIDER_DARKVISION, ([, feet, more]) => ({senses: [{sense: "darkvision", feet: Number(feet), more: Number(more)}]})],
	[SCORES, ([, one, two, amount]) => ({changes: [one, two].filter(Boolean).map(name => ({target: `ability.${abilityOf(name)}`, value: Number(amount)}))})],
	[SAVE_PROFICIENCY, ([, ability]) => ({saves: [abilityOf(ability)]})],
];

/** Of the rolls with a condition, only the ones that ask who casts the spell count in a state: "against spells cast by fiends". */
const FROM_WHOM = /^(?:against spells cast|you are forced to make) by \S/i;
const TWICE_AS_FAST = /^your (?:walking )?speed (?:is doubled|doubles)$/i;
/** The values and the changed rolls of one part of a sentence, or null. */
function usualValues (part) {
	const advantage = advantageOf(part);
	if (advantage?.condition) {
		const {targets, mode: kind, condition} = advantage;
		return FROM_WHOM.test(condition) ? {notes: [{targets, kind, condition}]} : null;
	}
	if (advantage) return {changes: advantage.targets.map(target => ({target, mode: advantage.mode}))};
	if (TWICE_AS_FAST.test(part)) return {rules: [{speedTimes: 2}]};
	const [form, read] = ONLY_IN_STATES.find(([expr]) => expr.test(part)) || [];
	return form ? read(form.exec(part)) : sentenceValues(part);
}

/** A spell changes a roll with it, and then the sheet can say that the spell weakens. */
const IS_PENALTY = /\bpenalty\b/i;
/** The same for a text with more forms, see `readMore` of readLasting. */
export const valuesOf = (part, readMore) => (IS_PENALTY.test(part) && readMore?.(part)) || usualValues(part) || readMore?.(part) || null;

const LISTS = ["skills", "expertise", "saves", "resist", "immune", "vulnerable", "conditionImmune", "senses", "speeds", "rules", "changes", "notes"];
/** Adds the values of a sentence to the ones of a state. */
export function merge (into, more) {
	for (const field of LISTS) if (more[field]?.length) into[field] = [...(into[field] || []), ...more[field]];
	if (more.walk) into.rules = [...(into.rules || []), {speed: more.walk}];
	if (more.armorClass) into.armorClass = more.armorClass;
	return into;
}

/** "You have a Fly Speed equal to your Speed if you aren't wearing any armor." */
const NO_ARMOR = / (?:if|while|as long as) you (?:aren't|are not) wearing (?:any )?armor$/i;

const LOWEST = new Set(["lowest", "atLeast"]);

/** What a sentence gives in its state: {values, options}, or null. */
export function readSentence (text, readMore) {
	if (NO_ARMOR.test(text)) {
		const values = valuesOf(text.replace(NO_ARMOR, ""), readMore);
		return values?.speeds?.length ? {values: {speeds: values.speeds.map(speed => ({...speed, noArmor: true}))}, options: null} : null;
	}
	const attackBoost = weaponAbility(text);
	if (attackBoost) return {values: {rules: [{attackBoost}]}, options: null};
	const critical = criticalRuleOf(text); // "When you score a critical hit, ..." depends on nothing else
	if (critical) return {values: {rules: [critical]}, options: null};
	const note = concentrationBonus(text);
	if (note) return {values: {notes: [note]}, options: null};
	// "Whenever you make an ability check, you can treat a roll of 9 or lower on the d20 as a 10"
	const lowest = rollsOf(text)?.notes.filter(({kind}) => LOWEST.has(kind));
	if (lowest?.length) return {values: {notes: lowest}, options: null};
	if (DEPENDS.test(text)) return null;
	const options = pickedValues(text);
	if (options) return {values: null, options};
	const parts = text.replace(GRANTING, ", you gain ").split(NEXT_PART).map(part => part.trim())
		.filter((part, i, all) => !isAboutOthers(part, all.slice(0, i).join(", ")))
		.map(part => valuesOf(withYou(part), readMore)).filter(Boolean);
	const whole = valuesOf(text, readMore);
	// The values of a whole sentence leave out the rolls: "You gain a +4 bonus to AC, and you have advantage on ...".
	const hasOnlyNotes = whole?.notes?.length && Object.keys(whole).length === 1;
	if (whole && !(hasOnlyNotes && parts.length)) {
		const withRolls = parts.filter(({changes}) => changes && !whole.changes);
		return {values: withRolls.reduce(merge, {...whole}), options: null};
	}
	return parts.length ? {values: parts.reduce(merge, {}), options: null} : null;
}
