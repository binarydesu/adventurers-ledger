// The values that a feature of a class or a subclass always gives, from its text. The books and homebrew often leave the
// fields of 5etools for resistances, senses and speeds empty. This module goes through the entries and finds out whether a
// value depends on an action, a time, a state or a choice. sentence-values.js reads the value of each sentence.
import {withAmount} from "./state-sentence.js";
import {MAX_SENTENCE, allTexts, sentences} from "./feature-text.js";
import {numberOf} from "./number-words.js";
import {OPENS_PARTS, PICKED_ONCE, PICKS_SOME} from "./pick-words.js";
import {damageTypes, noValues, readValue, sentenceValues} from "./sentence-values.js";
import {DAMAGE_TYPES, lc, stripTags} from "../util.js";

const DAMAGE = new Set(DAMAGE_TYPES);

/** "At 6th level, " before a value. The number must not be higher than the level of the feature. */
const AT_LEVEL = new RegExp("^(?:also )?(?:(?:starting|beginning) )?(?:at|by|from|when you reach|upon reaching|when you choose this [a-z ]{3,20} at) "
	+ "(?:(\\d+)(?:st|nd|rd|th) level|level (\\d+))(?:,? (?=(?:also )?your?\\b)|, )", "i");
/** "The spores in your body alter you: you can't be blinded" */
const HOW_IT_CHANGES = /^(?:the|your) [a-z' -]{3,60} (?:alters?|changes?|protects?|transforms?) you: (?=you\b)/i;
/** "While wearing or carrying an object that bears this rune": the character always has its object with it. */
const HAS_ITS_OBJECT = /^while (?:wearing or carrying|carrying or wearing) an object (?:inscribed with|that bears) this [a-z]{3,20}, (?=you\b)/i;
/** "You have no eyes, and cannot be blinded" */
const HAS_NO_PART = /^you have no [a-z]{3,12},? and (?=(?:can['’]t|cannot|are immune)\b)/i;
/** "all damage dealt by other creatures (their attacks, spells, and other effects)" */
const WHO_DEALS = /(?<=\bdealt by other creatures) \([^()]{3,80}\)/i;
/** The player sees this in the text. It limits nothing that stands before it. */
const CRITICAL_IS_NORMAL = /, and any critical hit against you (?:counts as|becomes) a normal hit(?: instead)?(?:,? unless you(?:['’]re| are) incapacitated)?(?=\.$)/i;
/** "You are immune to poison and disease, no longer need food or water, ...": the player sees the rest in the text. */
const NEEDS_NO_FOOD = /(?<=^you are immune to [a-z, ]{4,40}), no longer need (?:food|to eat)\b[^.]*/i;
const JOINED = /^(?:in addition|additionally|also|moreover|furthermore|finally|lastly)(?:, |,? (?=your?\b))/i;
const BULLET = /^[•*–-] ?(?=[a-z])/i;
/**
 * Not a state of the character: "you don't choose a separate species", how the feature starts, more damage of a critical hit, and a
 * limit that belongs to its own sentence only.
 */
const HARMLESS = /\byour reactions slow\b|\bwhile (?:underground|underwater|submerged in water)\b|\byou (?:do not|don['’]t) (?:choose|select)\b[^.]*|\beven (?:when|while|if)\b[^.]*|\bwhen you (?:choose|select|join|adopt|take|reach)\b[^,.]*\blevel\b|(?<=\S )while you (?:aren['’]t|are not) (?:wearing|wielding)\b[^.]*|\b(?:while|(?:as|so) long as) you (?:(?:aren['’]t|are not) incapacitated|are conscious)\b|\bif you already have\b[^.]*|\bif you(?:['’]re| are) playing an?\b[^.]*|\bwhen(?:ever)? you (?:land|score) a critical hit, the damage is (?:doubled|tripled|quadrupled)(?=\.?$)/gi;
/** A sentence that starts something: what follows it can depend on an action, a time or a state. */
const STARTS = /\b(?:while|(?<=^)(?:as|so) long as you\b|when|whenever|if|until|during|once|(?:re)?actions?|duration|lasts?|active|activated?|expend|spend|for (?:the next |up to )?(?:\d+|one|an?|ten) (?:minute|hour|round|turn|day)s?)\b/i;
/** With such words, a sentence of `STARTS` is about a state, a time or a condition. "Whenever a creature hits you" is only a moment. */
const STARTS_STATE = new RegExp("\\b(?:while|(?<=^)(?:as|so) long as you\\b|if|until|during|(?:re)?actions?|duration|lasts?|active|activated?"
	+ "|for (?:the next |up to )?(?:\\d+|one|an?|ten) (?:minute|hour|round|turn|day)s?"
	+ "|rag(?:e|es|ing)|enter|assume|become|transform|shift|forms?|stance|mode|use (?:this|your)|do so|summon|infuse|imbue|bond|attune|wear|don)\\b", "i");
/** The values behind such a sentence belong to another form of the character: "Your totem forms gain the following benefits:". */
const OTHER_FORM = /\byour [a-z ]{0,30}(?:trans)?form(?:ation)?s gain the following benefits\b|\byou (?:retain|keep) your (?:normal |own )?(?:game )?statistics\b/i;
/** The only condition is that the character wears no armor. */
const UNARMORED = /^(?:while|when) you (?:aren['’]t|are not) (?:wearing|wielding)\b[^,.]*, you (?:gain|have) the following benefits?:?$/i;
const CHOICE = /\b(?:choose|chosen|choice|chooses|one of|two of|either|may select an?|that changes with|your current|random(?:ly)?)\b/i;
/** The options are elsewhere in the feature: "select one of the form options listed at the end of this feature". */
const PICKS_LISTED = /\b(?:choose|select) one of the (?:[a-z-]+ ){1,3}(?:options?|forms?|cards?) (?:listed|described|found) (?:below|at the end of this feature)\b/i;
/** The values are on cards that the character draws and plays: "play this card", "each card in your hand". */
const ON_CARDS = /\bplay(?:ing)? (?:this|a) card\b|\bcard in your (?:[a-z]+ )?hand\b/i;
/** A sentence in a list that opens the options after it: "Choose one of the following upgrades:". */
const OPENS_OPTIONS = /\b(?:choose|select) one of the following\b[^.]*:$/i;
/** The name of a block with options: "Variant Feature (Choose 1)". */
const NAMES_CHOICE = /\(choose (?:\d|one|two)\)/i;
/** The level at which a block starts to count: the name "Level 5. Deep Sight", or "You gain this pact feature at 7th level" in it. */
const NAMED_LEVEL = /^level (\d+)\b/i;
const BLOCK_LEVEL = /^you gain this [a-z ]{0,20}feature at (\d+)(?:st|nd|rd|th) level$/i;
/** A sentence that limits what stands before it: "This benefit lasts for 1 hour", "To use this speed, ...". */
const LIMITS = /^(?:it|they|to use (?:this|these|it))\b[^.]*\b(?:lasts?|ends?|wear(?:ing)?)\b|(?<!\brange of )\b(?:this|these|that)(?: \w+){0,3} (?:benefits?|effects?|resistances?|immunit(?:y|ies)|senses?|darkvision|blindsight|speeds?|increases?|bonus|features?)\b[^.]*\b(?:lasts?|ends?|until|while|when|if|unless|only|wearing)\b|\bthis (?:form|mode|stance)\b[^.]*\b(?:lasts?|ends?)\b|\bto use (?:this|these)\b|\byou lose (?:this|these|it)\b|\bignores? (?:this|these) resistances?\b/i;
export {LIMITS};
/** This limits what the feature starts, and not the values before the sentence that starts it. */
const USED_UP = /^once you use this (?:feature|trait), you (?:can['’]t|cannot) use it again until\b/i;
const ACTION = /\b(?:as an?|(?:use|take) (?:an?|your)) (?:magic |bonus )?(?:action|reaction)\b/i;
/** "They love despair when uncovered. You gain the following benefits." What stands before it is only the story of the feature. */
const LISTS_BENEFITS = /^(?:as a result, )?you gain the following benefits$/i;
/** What the player takes for a time or learns: "Side effect: You gain ...", "when you meet its prerequisites" */
const BREWS = /^(?:side effect:|as a side effect, )/i;
const LEARNED = /\byou can learn\b[^.]*\bmeet (?:its|their) prerequisites?\b/i;
/** Whether the sentences are about something that the player takes for a time or learns. */
export const isBrew = lines => lines.some(line => BREWS.test(line) || LEARNED.test(line));

/** "You can't use a shield and gain this benefit", behind the sentence with the armor class. */
const SHIELD_ENDS_IT = /^you (?:can['’]t|cannot) (?:use|wield) a shield and (?:still )?(?:gain|have) (?:the|this|these) benefits?\b/i;

/** The character is always in its own aura, so a value for "you and your allies" is one for the character. */
const AURA = new RegExp("^(?:[^.;]{1,200}; )?you and (?:your allies (.+) while in (?:your|the) aura(?: of [a-z]+)?"
	+ "|(?:(?:any )?friendly creatures|(?:your )?allies) within \\d+ feet of you (.+?)(?: while (?:you are|you['’]re) conscious)?)$", "i");
/** "You and creatures of your choice within 10 feet of you cannot be grappled" */
const OF_CHOICE = /^(?:while (?:you are|you['’]re) not incapacitated, )?you and creatures of your choice within \d+ feet of you (?=(?:cannot|can['’]t) be\b)/i;
/** What happens to somebody else in the aura is no limit for the character. */
const ENDS_FOR_ONE = /\b(?:neither benefit|this benefit doesn't) works? against that creature\b/i;
const ALLY_ENTERS = /^if an? (?:[a-z]+ )?(?:ally|creature) enters the aura\b/i;

/** "Spines emerge from your body, granting you resistance to fire damage": how the value comes to the character. */
const GRANTS_YOU = /^(?!(?:when|while|if|once|whenever|until|as an?|during|for|on)\b)[^.:;]{5,120}, (?:granting|giving) you (?=[a-z+])/i;

/** Some books speak of the character by its class: "the paladin gains". */
function addressed (body, className) {
	const gains = `the ${className} gains `;
	return className && lc(body).startsWith(gains) ? `you gain ${body.slice(gains.length)}` : body;
}

/** A sentence without the words before its value, such as "At 6th level, in addition, ". It speaks to the character. */
function bodyOf (written, isOnlyEntry, className) {
	const line = written.replace(BULLET, "");
	const at = AT_LEVEL.exec(line);
	const words = line.slice(at?.[0].length || 0).replace(WHO_DEALS, "").replace(HOW_IT_CHANGES, "")
		.replace(HAS_NO_PART, "you ").replace(HAS_ITS_OBJECT, "").replace(GRANTS_YOU, "you gain ")
		.replace(OF_CHOICE, "you ").replace(NEEDS_NO_FOOD, "").replace(CRITICAL_IS_NORMAL, "");
	const body = words.replace(JOINED, "").replace(isOnlyEntry ? /[.,]$/ : /\.$/, "");
	const [, ofAllies, ofCreatures] = AURA.exec(body) || [];
	const value = ofAllies || ofCreatures;
	return {body: value ? `you ${value}` : addressed(body, className), fromLevel: at ? Number(at[1] || at[2]) : 0};
}

const ARMOR_KINDS = "((?:light|medium|heavy)(?:(?:, |,? or )(?:light|medium|heavy))*)";
/** "While wearing heavy armor, you have", also behind a first part: "Your weapons are magic weapons, and while you are ..." */
const IN_ARMOR = new RegExp(`^(?:[^,]{3,60}, and )?while (?:you(?: are|'re) )?wearing ${ARMOR_KINDS} armor, (?=you (?:have|gain) )`, "i");
/**
 * The defenses that a feature gives only to a character that wears such armor: [{kinds: ["heavy"], values}]. It reads the
 * text and the lists without names. A named block can be an option.
 */
export function defensesInArmor ({entries}) {
	const lists = (Array.isArray(entries) ? entries : []).flatMap(entry => (entry?.type === "list" ? entry.items || [] : [entry]));
	return lists.filter(text => typeof text === "string").flatMap(sentences).flatMap(line => {
		const [start, kinds] = IN_ARMOR.exec(line) || [];
		const values = start && sentenceValues(line.slice(start.length));
		return values ? [{kinds: lc(kinds).split(/,? or |, /), values}] : [];
	});
}

/** A time that is only a moment, such as a hit. "Additionally, you gain ..." behind it is a benefit of its own. */
const MOMENT = "moment";
const isOwnBenefit = (line, {time, choice}) => time === MOMENT && !choice && JOINED.test(line);

/** What a sentence without a value starts. It changes `state`, which counts for all that comes after it. */
function readState (line, body, state) {
	const rest = line.slice(0, MAX_SENTENCE).replace(HARMLESS, "");
	if (PICKS_SOME.test(rest)) state.pick = true;
	if (UNARMORED.test(body)) {
		state.unarmored = true;
		return;
	}
	if (OTHER_FORM.test(rest)) state.time = true;
	if (STARTS.test(rest) && state.time !== true) {
		state.isStory = !state.time && !/\byou\b/i.test(rest);
		state.time = STARTS_STATE.test(rest) ? true : MOMENT;
	}
	if (CHOICE.test(rest) || PICKED_ONCE.test(rest) || OPENS_PARTS.test(rest)) state.choice = true;
}

/** What a value or a feature depends on, or null: an action or a state, a choice, or no armor. */
function limitOf ({time, choice, unarmored}) {
	if (time) return "time";
	if (choice) return "choice";
	return unarmored ? "unarmored" : null;
}

/** The level at which a block of a feature starts to count, or 0. */
function levelOfBlock ({name, entries}) {
	const first = typeof entries?.[0] === "string" ? stripTags(entries[0]).replace(/\.$/, "") : "";
	return Number((NAMED_LEVEL.exec(name || "") || BLOCK_LEVEL.exec(first))?.[1]) || 0;
}

/** Reads the points of a list. They do not depend on each other, but one of them can open the options after it. */
function readItems (items, state, out, level, depth) {
	const now = {...state};
	for (const item of items) {
		readEntries([item], now, out, level, depth);
		if (typeof item === "string" && OPENS_OPTIONS.test(item)) now.choice = true;
	}
}

/** The feature that a reference names, or null for another entry. */
function refOf (entry) {
	if (entry.type === "refClassFeature") return entry.classFeature;
	return entry.type === "refSubclassFeature" ? entry.subclassFeature : null;
}

/**
 * `state` tells what the text before this entry started: `time` for an action or a state, `choice` for a choice,
 * `unarmored`, and `pick` when the player takes only some of the features.
 */
function readEntries (entries, state, out, level, depth) {
	const now = {...state};
	const texts = entries.map(e => (typeof e === "string" ? sentences(withAmount(stripTags(e))) : []));
	// A very long sentence has no known form, and it can say anything.
	const startsLater = allTexts(entries).flatMap(sentences).some(line => ACTION.test(line));
	const isLimit = line => LIMITS.test(line) && !(startsLater && USED_UP.test(line));
	if (texts.flat().some(line => line.length > MAX_SENTENCE || (isLimit(line) && !ALLY_ENTERS.test(line) && !ENDS_FOR_ONE.test(line)))) now.time = true;
	if (texts.flat().some(line => BREWS.test(line))) now.time = true;
	if (texts.flat().some(line => LEARNED.test(line))) now.choice = true;
	entries.forEach((e, i) => {
		for (const line of texts[i]) {
			// A named part with a price is one that the player buys.
			if (depth && /^cost: /i.test(line)) now.choice = true;
			const {body, fromLevel} = bodyOf(line, entries.length === 1, out.of.className);
			if (out.armorClass && SHIELD_ENDS_IT.test(body)) out.armorClass.shield = false;
			const isValue = (!limitOf(now) || isOwnBenefit(line, now)) && fromLevel <= level && readValue(body, out);
			if (!isValue) readState(line, body, now);
			if (now.time === MOMENT && now.isStory && LISTS_BENEFITS.test(body.replace(/[.:]$/, ""))) now.time = null;
		}
		if (!e || typeof e !== "object" || depth > 6) return;
		const ref = refOf(e);
		if (ref) {
			if (limitOf(now)) out.bound.set(String(ref), limitOf(now));
			if (now.pick) out.picks.add(String(ref));
			return;
		}
		if (![undefined, "entries", "section", "options", "list", "item"].includes(e.type)) return;
		// A feature without a level counts from level 1.
		const isLater = levelOfBlock(e) > Math.max(level, 1);
		const inner = {...now, choice: now.choice || e.type === "options" || NAMES_CHOICE.test(e.name || "") || isLater};
		if (Array.isArray(e.items)) readItems(e.items, inner, out, level, depth + 1);
		if (Array.isArray(e.entries)) readEntries(e.entries, inner, out, level, depth + 1);
		if (typeof e.entry === "string") readEntries([e.entry], inner, out, level, depth + 1);
	});
}

/** "You now have resistance to a damage type determined by your patron's kind: bludgeoning (dao), thunder (djinni), ..." */
const BY_KIND = /^you (?:now )?have resistance to a damage type determined by your patron's (?:genie )?kind: ((?:(?:, |,? or )?[a-z]+ \([a-z]+\))+)\.$/i;
/** The resistance for each kind of patron that a feature names: Map of the kind to its damage type. Most features have none. */
export function resistanceByKind ({entries}) {
	const lines = (Array.isArray(entries) ? entries : []).flatMap(entry => (typeof entry === "string" ? sentences(entry) : []));
	const list = lines.map(line => BY_KIND.exec(line)?.[1]).find(Boolean) || "";
	const rows = [...lc(list).matchAll(/([a-z]+) \(([a-z]+)\)/g)];
	return new Map(rows.filter(([, type]) => DAMAGE.has(type)).map(([, type, kind]) => [kind, type]));
}

const LIST = "([a-z, ]{5,120}?)";
/** How a text lets the player choose a damage type, with the resistance in the same sentence or in the next one: [form, count]. */
const CHOOSES_TYPE = [
	`(?:you )?(?:choose|select) one of (?:the following|those|these)(?: damage)? types(?: of damage)?: ${LIST}`,
	`(?:additionally, |when you [a-z ]{3,40}, )?(?:you )?(?:choose|select) (?:one damage type from |either )?${LIST}(?: damage)?`,
].map(form => new RegExp(`^${form}(?:\\.|; (?=you gain resistance\\b))`, "i"));
const OF_YOUR_CHOICE = new RegExp(`^you (?:have|gain) resistance to (one|two|three) of the following damage types of your choice: ${LIST}\\.$`, "i");
const HAS_CHOSEN_TYPE = /(?:^|; )you (?:have|gain) resistance to (?:that|the chosen) (?:damage(?: type)?|type of damage)(?:\.|, and when(?:ever)? )/i;
/** The player can choose another type later, or the choice depends on something. */
const CAN_CHANGE = /\b(?:changes?|different|another|replaces?|whenever|finish|until|start of)\b/i;
/** A further pick of the same feature. */
const PICKS_AGAIN = /\bmore than once\b[^.]{0,160}\bdifferent [a-z ]{3,40} each time\.$/i;

/** {from, count}: the damage types of which the player chooses some for good, or null. */
function chosenResistance (entries) {
	const lines = allTexts(entries).flatMap(sentences).filter(line => !PICKS_AGAIN.test(line));
	const isForGood = at => !lines.some(line => CAN_CHANGE.test(line)) && !lines.slice(0, at).some(line => STARTS.test(line.replace(HARMLESS, "")));
	const found = lines.findIndex(line => OF_YOUR_CHOICE.test(line));
	if (found >= 0) {
		const [, count, list] = OF_YOUR_CHOICE.exec(lines[found]);
		const from = damageTypes(list);
		return from && isForGood(found) ? {from, count: numberOf(count)} : null;
	}
	for (const form of CHOOSES_TYPE) {
		const at = lines.findIndex(line => form.test(line) && damageTypes(form.exec(line)[1]));
		if (at < 0) continue;
		const isGiven = HAS_CHOSEN_TYPE.test(lines[at]) || HAS_CHOSEN_TYPE.test(lines[at + 1] || "");
		return isGiven && isForGood(at) ? {from: damageTypes(form.exec(lines[at])[1]), count: 1} : null;
	}
	return null;
}

const fixedCache = new WeakMap();
/**
 * What a feature of a class or a subclass always gives: {resist, immune, vulnerable, conditionImmune, senses: [{sense, feet, more?,
 * ofSpecies?}], speeds: [{mode, feet}], walk, rules, armorClass, bound, picks}. `rules` are hit points and the bonuses of
 * text-effects.js in the form of FLAT_EFFECTS, and `armorClass` is {base, abilities, shield} for a character without
 * armor. `more` counts instead of `feet` for a character that has the sense already. `feet` null is a speed equal to the
 * walking speed. `walk` is added to it. A value that depends on an action, a time, a state or a choice gives nothing.
 * `bound` has the features that the text names after such words, with "time", "choice" or "unarmored" (no armor is the
 * only condition). `picks` has the ones of which the player takes only some. `resistSomeOf` is {from, count}: the
 * damage types of which the player chooses some for good, or null. `isRaised`: a
 * resistance of the feature becomes an immunity for a character that has it already.
 */
export function fixedValues (ent) {
	let hit = fixedCache.get(ent);
	if (hit) return hit;
	hit = {...noValues(), bound: new Map(), picks: new Set()};
	// `of` is only for the forms that need the class or the level of the feature.
	hit.of = {className: lc(ent.className), level: Number(ent.level) || 1};
	hit.resistSomeOf = null;
	if (Array.isArray(ent.entries)) {
		const choice = NAMES_CHOICE.test(ent.name || "") || allTexts(ent.entries).some(text => PICKS_LISTED.test(text) || ON_CARDS.test(text));
		readEntries(ent.entries, {choice}, hit, Number(ent.level) || 0, 0);
		hit.resistSomeOf = chosenResistance(ent.entries);
	}
	delete hit.of;
	fixedCache.set(ent, hit);
	return hit;
}
