// What a feature gives only for a time, or while something lasts: "While raging, you have resistance to bludgeoning
// damage." The sheet cannot know when that is, so the player switches such a state on and off. This module reads the
// states from the text, with the same sentences that sentence-values.js knows for lasting values. It also finds what the
// player picks for it, for example one damage type. A sentence with another form gives nothing.
import {ABILITY, abilityOf} from "./ability-words.js";
import {isBrew} from "./fixed-values.js";
import {sentenceValues} from "./sentence-values.js";
import {advantageOf, rollsOf} from "./text-rolls.js";
import {canGoOn, durationIn, featureDuration} from "./durations.js";
import {MAX_DEPTH, MAX_SENTENCE, NOT_ABOUT_FEATURE, sentences} from "./feature-text.js";
import {weaponAbility} from "./weapon-ability.js";
import {DAMAGE_TYPES, SKILLS, displayName, lc, slug, stripTags} from "../util.js";

// ---------- The time that a sentence names ----------

const COUNT = "(?:\\d+(?:d\\d+)?|one|an?|ten|two|three|eight)";
/** It is over before the next turn of others, so nobody switches it on. */
const THIS_TURN = new RegExp("\\b(?:until|for|before|on|during) (?:the )?(?:end of )?(?:the|that|this|your|each) (?:current |same )?"
	+ "(?:turn|action|attack|roll|move|movement)\\b|\\brest of (?:the|that|your) turn\\b", "gi");
const LONG_TIME = new RegExp("\\b(?:until|before) (?:you|the end of your)[^.]{0,40} long rest\\b"
	+ `|\\bfor (?:the next )?(?:(?:8|eight|24|12|10|ten) hours|${COUNT} days?)\\b`, "i");
/** "whenever you are not underground or indoors": the player switches it for the place, and no rest ends it. */
const AT_PLACE = "(?:while|when|whenever|as long as) you(?:'re| are)(?: not|n't)? (?:underground|indoors|outdoors|outside)"
	+ "(?: (?:or|and) (?:underground|indoors))?";
const AT_A_PLACE = new RegExp(`\\b${AT_PLACE}\\b`, "i");
/** No rest ends such a state. */
const WHILE_KEPT = /\bas long as the [a-z' ]{3,30} is in (?:your|the creature's) possession\b|\blasts until you use this feature again\b/i;
const SAME_TIME = /\b(?:for|during) (?:the duration of )?(?:that|this) (?:time|duration|period)\b|\bfor the duration\b/i;
/** "while you", "while this form is active". "While all rangers know the wilds" is no time. */
const WHILE = "\\bwhile (?=(?:you|your|in|it|they|this|that|these|the|active|transformed|raging|shifted|within|under|using|wearing|concentrating"
	+ "|maintaining)\\b)";
const A_TIME = new RegExp(`\\bfor (?:the next |up to |a duration of )?${COUNT} (?:minutes?|hours?|rounds?)\\b|\\bfor the next (?:minute|hour|round)\\b|${WHILE}`
	+ "|\\b(?:until|during|duration|as long as|active)\\b|\\blasts?\\b", "i");
/** The words about the uses of the feature, and about what the character wears, are not about the time of a state. */
const NO_STATE = [
	/\b(?:again|regains?|can't (?:use|do)|expended)\b[^.]*\b(?:until|when|rest)\b/gi,
	/\bonce you (?:use|have used)\b/gi,
	/\buntil they\b[^.,]*/gi,
	/\buntil you suffer level \d exhaustion\b/gi,
	/\bfor (?:the |its |both (?:the )?)?attack and damage rolls\b/gi,
	/\b(?:while|as long as|if|even (?:while|when|if)) [^.,]{0,30}\b(?:wearing|wielding|isn't active|incapacitated|conscious)\b[^.,]*/gi,
];
const withoutLimits = line => NO_STATE.reduce((words, form) => words.replace(form, ""), line);
const AT_REST = /\bwhen(?:ever)? you (?:finish|complete) an? ((?:short|long) (?:or (?:short|long) )?rest)\b/i;
/** The player can pick again after such a rest. */
const PICKS_AT_REST = /\b(?:choose|choice|gains?|chosen|pick)\b/i;

// ---------- The words of a state around a value ----------

const RAGING = "(?:while|when) (?:you(?:'re| are) )?raging|while (?:in|under) (?:a|your) rage|(?:while|when|as long as) your rage is active"
	+ "|during (?:your|a) rage|(?:while|when) you rage|until (?:your|the) rage ends";
const LASTING = "(?:is|are) (?:active|summoned|present|manifested|grown|unfurled|out|raised|in effect)|(?:lasts?|exists?|remains?(?: active)?)";
const SOMETHING = "[A-Za-z][A-Za-z' -]{0,40}?";
const IN_STATE = [
	RAGING,
	AT_PLACE,
	"(?:while|when|as long as) (?:you(?:'re| are) )?(?:in|within|using|under|wearing|wreathed in|surrounded by|transformed(?: by| using| with| into)?) "
		+ `(?:this|that|the|your|these) ${SOMETHING}`,
	"(?:while|when|as long as) (?:you(?:'re| are) )?(?:(?:shape-?)?shifted(?: with this (?:trait|feature))?|transformed"
		+ "|enlarged|manifested|in it|active|under this effect)",
	`(?:while|when|as long as) (?:it|they|(?:this|the|your|these) ${SOMETHING}) ${LASTING}`,
	"(?:while|as long as) you (?:maintain|are maintaining) (?:your )?concentration on [^,.]{3,40}",
	"while (?:you(?:'re| are) )?(?:maintaining concentration|concentrating) on [^,.]{3,40}",
	"when(?:ever)? you (?:finish|complete) an? (?:short|long) (?:or (?:short|long) )?rest",
	"in (?:this|that) (?:form|shape|state)",
	"for the duration(?: of [^,.]{3,40})?|(?:for|during) (?:the duration of )?(?:that|this) (?:time|duration|period)|during it|until then",
	`for (?:the next |up to )?${COUNT} (?:minutes?|hours?|rounds?)|for the next (?:minute|hour|round)`,
	"until [^,.]{3,60}? (?:ends?|fades?|expires?|disappears?|emerge|rest|dismiss it|turn|incapacitated)(?: \\(no action required\\))?",
	`that lasts? for ${COUNT} (?:minutes?|hours?)(?:, during which you can hover)?`,
].join("|");
const STARTS_IT = "as an? (?:bonus action|magic action|action|reaction)(?: on your turn)?";
const BEFORE = new RegExp(`^(?:${IN_STATE}|${STARTS_IT}), (?=your?\\b)`, "i");
const BEHIND = new RegExp(`,? (?:${IN_STATE})(?=\\.?$)`, "i");
/** "you can use your action to gain", "you can expend one use of it to give yourself" */
const TO_GAIN = /^you can (?:use|take|expend|spend) [^.;]{3,80}? to (?:gain|give yourself|grant yourself|have) /i;
/** "you gain the ability to sprout a pair of wings from your back, gaining" */
const ABLE_TO_GAIN = /^(?:(?:starting )?at \d+(?:st|nd|rd|th) level, )?you (?:gain|have) the ability to (?:sprout|grow|manifest|create) [^.,;]{3,60}, gaining /i;
/** "In addition, you can invoke the rune as a bonus action, gaining" */
const STARTED_BY_ACTION = /^(?:in addition, )?you can (?:invoke|activate) (?:the|this) [a-z ]{3,25} as an? (?:bonus )?action, gaining /i;
const CAN_GAIN = /^you can (?:gain|have|(?:give|grant) yourself) /i;
/** "This spectral cloak grants you", "granting you", "which gives you" */
const GRANTING = /,? (?:and |which |that )?(?:grant(?:ing|s)?|giv(?:ing|es|e)) you (?=an? |the |resistance|immunity|advantage)/gi;
/** "You are blessed with an otherworldly presence, gaining advantage on all Charisma checks" */
const AND_GAINING = /^you are [^,.]{3,60}, gaining (?=(?:advantage|resistance|immunity) )/i;
const NEXT_PART = /(?:[,;] and |[,;] | and )(?=(?:you(?:'re| are| have| gain| can)?|have|gain|are immune|if|once (?:on each|per)|no creature|your (?:walking )?(?:speed|ac|reach|size|armor))\b)/i;
/** The second part has a state of its own: "..., and while the Dragon is active, you have" */
const OWN_STATE = /[,;] (?:and|but) (?=(?:while|until|during|for the duration)\b)/i;
/** A part of a sentence that starts so depends on something that the player has to check for each roll. */
const DEPENDS = /^(?:to (?:gain|use|have)|if|when|while|whenever|once|as long as|at the (?:start|end)|after|unless|until|on your)\b/i;
const JOINED = /^(?:in addition|additionally|also|moreover|furthermore|finally|at the same time), /i;

const AT_LEVEL = /^(?:(?:starting|beginning) )?at \d+(?:st|nd|rd|th) level, (?=your?\b)/i;
/** Other words for the character, and words that say nothing about a value. */
const ITSELF = [
	[/^(?:as a side effect,|side effect:) /i, ""],
	[/,? (?:while|as long as|if) [^.]{0,60}\b(?:aren't|are not) incapacitated$/i, ""], [/ \((?:including|no action)[^)]{1,80}\)/gi, ""],
	[/^you grant yourself /i, "you gain "], [/^your spirit and body (?=gain|have)/i, "you "], [/^the (?:bearer|wearer) gains /i, "you gain "],
	[/^the (?:bearer|wearer)'s /i, "your "],
];
/** An option can leave out the verb: "Proficiency in Constitution saving throws", "An increase to speed of 10 feet". */
const WITHOUT_VERB = [
	[/, as described in chapter \d+(?=\.?$)/i, ""],
	[/^(?=(?:darkvision out to|proficiency in|resistance to) )/i, "you gain "],
	[/^an increase to (?:their |your )?speed (?:of|by) (\d+) feet(?: while the creature is unencumbered)?/i, "your speed increases by $1 feet"],
];
/** What helps the creature that has an object, such as a stone. The character can keep it. */
const OF_KEEPER = [
	[/^the creature's /i, "your "], [/^(?:the creature|a creature with the [a-z' ]{3,30} in its possession) gains /i, "you gain "],
];
const replaceAll = (forms, text) => forms.reduce((words, [form, by]) => words.replace(form, by), text);
/** A sentence in the usual words, for its place in the text. */
const usualWords = (line, {option, time}) => replaceAll([...(time === "kept" ? OF_KEEPER : []), ...(option ? WITHOUT_VERB : [])], line);

const plain = text => text.replace(/\.$/, "").replace(JOINED, "");
/** Words that say who does something: the character, or others. */
const ABOUT_YOU = /(?:^|, |\b(?:action|then|and|but|both) )(?:your?|the character)\b/i;
const ABOUT_OTHERS = /\bthey\b|^(?:on a fail[^,]*, )?(?:all|each|any|every)\b/i;
/** "Each creature is deafened and has ..." or "... they fall and have ...": the part without a "you" is about others. */
function isAboutOthers (part, before) {
	if (!/^(?:have|gain|are)\b/i.test(part)) return false;
	return before ? ABOUT_OTHERS.test(before) || !ABOUT_YOU.test(before) : part.startsWith("have ");
}
const withYou = part => (/^(?:have|gain|are)\b/i.test(part) ? `you ${part}` : part);

/** A sentence without the words of its state: {text, isInState}. */
function withoutState (sentence) {
	let text = plain(sentence);
	let isInState = false;
	const cut = (form, by = "") => {
		const next = text.replace(form, by);
		if (next !== text) isInState = true;
		text = next;
	};
	text = replaceAll(ITSELF, text).replace(AT_LEVEL, "");
	cut(BEFORE);
	cut(BEHIND);
	cut(TO_GAIN, "you gain ");
	cut(ABLE_TO_GAIN, "you gain ");
	cut(STARTED_BY_ACTION, "you gain ");
	text = text.replace(AND_GAINING, "you gain ");
	text = text.replace(CAN_GAIN, "you gain ").replace(JOINED, "");
	return {text: replaceAll(ITSELF, text), isInState};
}

// ---------- The values ----------

/** What a player can pick: "resistance to one of the following damage types of your choice: acid, cold, or fire" */
const ALL_TYPES = "(?:one|a) (?:damage type|type of damage)(?: of your choice)?";
const TYPES = "([a-z]+(?:, [a-z]+)*,? (?:or|and) [a-z]+)";
const PICKS = [
	new RegExp(`^you (?:have|gain) resistance to (one|two) of the following (?:damage types|types of damage)(?: of your choice)?: ${TYPES}(?: damage)?$`, "i"),
	new RegExp(`^you (?:have|gain) resistance to (?:either |your choice of )?${TYPES} damage \\((?:your choice|choose (?:one )?)[^)]{0,60}\\)$`, "i"),
	new RegExp(`^you (?:have|gain) resistance to your choice of ${TYPES}(?: damage)?$`, "i"),
	new RegExp(`^you (?:have|gain) resistance to ${ALL_TYPES}: ${TYPES}(?: damage)?$`, "i"),
	new RegExp(`^you (?:have|gain) resistance to ${ALL_TYPES}(?:,? other than ([a-z]+))?$`, "i"),
];
/** "You gain resistance to the damage type chosen for the drake's Draconic Essence": another feature names the types. */
const CHOSEN_FOR = /^you (?:have|gain) resistance to the (?:damage type|type of damage) chosen for ([^,.]{3,60})$/i;
const DRACONIC = /\b(?:draconic|dragon|drake)/i;
const DRACONIC_TYPES = ["acid", "cold", "fire", "lightning", "poison"];
const CHOOSES = [
	new RegExp("\\bchoose (?:one of (?:the following|these|those) (?:damage types|types of damage)"
		+ "|(?:one|a) (?:damage type|type of damage)(?: (?:from|among|of) the following(?: list)?)?"
		+ `|one of the following)(?: \\([^)]*\\))?: ${TYPES}`, "i"),
	/\bchoose (?:one|a) (?:damage type|type of damage)(?:,? other than ([a-z]+)\b)?(?! (?:from|among|of) |:)/i,
];
/** "you can choose one skill or tool proficiency that you lack and gain it", "you choose one skill or tool. For 10 minutes, ..." */
const LACKS_SKILL = /^you can choose one skill(?: or tool)? proficiency that you lack and gain it\b/i;
const HAS_SKILL = /^you (?:have|gain) proficiency (?:in|with) (?:the|that) chosen (?:skill|skill or tool)$/i;
/** "resistance to a damage type associated with your land choice, as shown in the table" */
const IN_TABLE = /\bresistance to (?:a|one) (?:damage type|type of damage)\b.*\b(?:shown|detailed|listed|table)\b/i;
const SKILL_PICK = /^you (?:have|gain) (?:proficiency (?:in|with) one skill(?: or tool)?|one skill(?: or tool)? proficiency)(?: of your choice)?(?: that you (?:lack|don't have))?$/i;
const HAS_CHOSEN = /^you (?:have|gain) resistance to (?:that|the chosen) (?:damage type|type of damage|type|damage)(?: until you choose [^.]*)?$/i;

/** The damage types in a list, or null when a word is none. */
function typesIn (text) {
	const types = lc(text).split(/,? (?:or|and) |, /);
	return types.every(type => DAMAGE_TYPES.includes(type)) ? types : null;
}

function typesOf (match) {
	const words = match.slice(1).filter(Boolean);
	const list = words.find(word => /[, ]/.test(word));
	if (list) return typesIn(list);
	const except = words.map(lc).filter(word => word !== "one");
	return DAMAGE_TYPES.filter(type => !except.includes(type));
}

/** Each pair of a list, for "two of the following". */
const pairs = list => list.flatMap((a, i) => list.slice(i + 1).map(b => [a, b]));

const typeOptions = groups => groups.map(types => ({
	value: slug(types.join(" ")), label: types.map(displayName).join(", "), values: {resist: types},
}));

/** The options of a table with a damage type in each row: "Arid" gives "Fire". */
function tableOptions (entries) {
	const table = findTable(entries);
	return (table?.rows || []).flatMap(row => {
		const cells = (Array.isArray(row) ? row : []).map(cell => (typeof cell === "string" ? stripTags(cell).trim() : ""));
		const type = cells.map(lc).find(cell => DAMAGE_TYPES.includes(cell));
		return type && slug(cells[0]) ? [{value: slug(cells[0]).slice(0, 60), label: `${cells[0]} (${displayName(type)})`, values: {resist: [type]}}] : [];
	});
}

function findTable (node, depth = 0) {
	if (!node || typeof node !== "object" || depth > MAX_DEPTH) return null;
	if (node.type === "table") return node;
	return (Array.isArray(node) ? node : [node.entries].flat()).map(child => findTable(child, depth + 1)).find(Boolean) || null;
}

const skillOptions = () => Object.keys(SKILLS).map(skill => ({value: slug(skill), label: displayName(skill), values: {skills: [skill]}}));

/** The options of a sentence that lets the player pick damage types or a skill, or null. */
function pickedValues (text) {
	if (SKILL_PICK.test(text) || HAS_SKILL.test(text) || LACKS_SKILL.test(text)) return skillOptions();
	const [, chosenFor] = CHOSEN_FOR.exec(text) || [];
	if (chosenFor) return typeOptions((DRACONIC.test(chosenFor) ? DRACONIC_TYPES : DAMAGE_TYPES).map(type => [type]));
	const match = PICKS.map(form => form.exec(text)).find(Boolean);
	const types = match && typesOf(match);
	if (!types) return null;
	return typeOptions(lc(match[1]) === "two" ? pairs(types) : types.map(type => [type]));
}

/** "You gain a bonus to damage rolls against the cursed target. The bonus equals your proficiency bonus." is one value. */
const BONUS_EQUALS = /\b(you gain a bonus to [^.]{3,80})\. The bonus equals (your [^.]{3,60})\./gi;
const inOneSentence = text => text.replace(BONUS_EQUALS, "$1 equal to $2.");

const THE_TARGET = "(?:the|your) (?:[a-z]+ )?(?:target|creature|foe|enemy|quarry)";
/** What counts only against the target of the state. The player switches the state off for another target. */
const DAMAGE_TO_TARGET = new RegExp(`^you gain a bonus to damage rolls against ${THE_TARGET} equal to your proficiency bonus$`, "i");
const CRITICAL_AT_TARGET = new RegExp(`^any attack rolls? you make against ${THE_TARGET} (?:is|are) (?:a )?critical hits?`
	+ " on a roll of (18|19) or 20(?: on the d20)?$", "i");
const FASTER_THAN_WALK = /^you (?:have|gain) an? (climb|swim|fly)(?:m?ing)? speed equal to twice your (?:walking )?speed$/i;
const SAVE_PROFICIENCY = new RegExp(`^you (?:have|gain) proficiency in (${ABILITY}) saving throws(?: and one of the following benefits\\b.*)?$`, "i");
/** "Darkvision with a range of 60 feet or increases the range of its Darkvision by 60 feet" */
const WIDER_DARKVISION = /^you gain darkvision with a range of (\d+) feet or increases the range of its darkvision by (\d+) feet$/i;
/** [form, match => values] */
const ONLY_IN_STATES = [
	[DAMAGE_TO_TARGET, () => ({changes: [{target: "damage", by: "pb"}]})],
	[CRITICAL_AT_TARGET, ([, roll]) => ({rules: [{criticalFrom: Number(roll)}]})],
	[FASTER_THAN_WALK, ([, mode]) => ({speeds: [{mode: lc(mode), feet: null, times: 2}]})],
	[WIDER_DARKVISION, ([, feet, more]) => ({senses: [{sense: "darkvision", feet: Number(feet), more: Number(more)}]})],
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

/** The same for a text with more forms, see `readMore` of readLasting. */
export const valuesOf = (part, readMore) => usualValues(part) || readMore?.(part) || null;

const LISTS = ["skills", "expertise", "saves", "resist", "immune", "vulnerable", "conditionImmune", "senses", "speeds", "rules", "changes", "notes"];
/** Adds the values of a sentence to the ones of a state. */
function merge (into, more) {
	for (const field of LISTS) if (more[field]?.length) into[field] = [...(into[field] || []), ...more[field]];
	if (more.walk) into.rules = [...(into.rules || []), {speed: more.walk}];
	if (more.armorClass) into.armorClass = more.armorClass;
	return into;
}

/** "You have a Fly Speed equal to your Speed if you aren't wearing any armor." */
const NO_ARMOR = / (?:if|while|as long as) you (?:aren't|are not) wearing (?:any )?armor$/i;

/** What a sentence gives in its state: {values, options}, or null. */
function readSentence (text, readMore) {
	if (NO_ARMOR.test(text)) {
		const values = valuesOf(text.replace(NO_ARMOR, ""), readMore);
		return values?.speeds?.length ? {values: {speeds: values.speeds.map(speed => ({...speed, noArmor: true}))}, options: null} : null;
	}
	const attackBoost = weaponAbility(text);
	if (attackBoost) return {values: {rules: [{attackBoost}]}, options: null};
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

// ---------- The walk through a feature ----------

const BLOCKS = [undefined, "entries", "section", "options", "list", "item"];
const CHOICE = /\b(?:choose|chose|chosen|choice|one of the following|either|options?|based on|depend(?:s|ing) on|determined by)\b/i;
/** "You can select three of the following properties:" */
const SOME_OF = new RegExp("\\b(?:choose|select|pick|gain|have|(?:gives?|grants?) (?:the )?\\w+|up to) "
	+ `(?:up to )?(?:${COUNT}|four) of (?:the following|these)\\b`, "i");
/** "A creature of your choice gains the following benefits:": all of them count. */
const ALL_OF = /\b(?:gains?|have|has|gets?|receives?) the following (?:benefits|effects|properties)\b/i;
const ONE_OF = /\b(?:choose|gain|suffer|(?:gives?|grants?) \w+) (?:one of the following|the benefit from the following)\b/i;
/** The stages of a curse do not count together. */
const STAGE = /^stage \d/i;
const refOf = entry => [entry.classFeature, entry.subclassFeature].find(ref => typeof ref === "string") || null;
const nameOf = entry => stripTags(String(entry.name || refOf(entry)?.split("|")[0] || "")).replace(/[.:]\s*$/, "").trim();

export const BOLD_NAME = /^\{@b(?:old)? ([^{}]{2,60}?)[.:]?\}[.:]?\s+(?=\S)/;
/** Some texts write a named option as "{@b Celestial.} You have ...", or put it alone into a block without a name. */
function asBlock (entry, depth = 0) {
	const [start, name] = (typeof entry === "string" && BOLD_NAME.exec(entry)) || [];
	if (name) return {type: "entries", name, entries: [entry.slice(start.length)]};
	const isWrapper = entry && typeof entry === "object" && !entry.name && Array.isArray(entry.entries) && entry.entries.length === 1;
	return isWrapper && entry.entries[0] && typeof entry.entries[0] === "object" && depth < MAX_DEPTH ? asBlock(entry.entries[0], depth + 1) : entry;
}

/** "For each point you spend, you can gain one of the following benefits": each option has a switch of its own. */
const FOR_EACH = /\bfor each [^.]{3,60}, you (?:can )?(?:gain|choose) one of the following\b/i;
const MAX_LABEL = 60;
/**
 * The name of an option without a name, from its own words: "You gain a flying speed equal to your walking speed, and ..."
 * is "Flying speed equal to your walking speed".
 */
function labelFrom (text) {
	if (/^resistance to [^.]*\byour choice\b/i.test(text)) return "Resistance";
	const words = stripTags(text).replace(/\.$/, "").replace(/^you (?:gain|have|can) (?:an? )?/i, "").split(/\.(?:\s|$)|(?<=[^,;(]{12})[,;(]/)[0].trim();
	const short = words.length > MAX_LABEL ? `${words.slice(0, MAX_LABEL - 1).replace(/\s+\S*$/, "")}…` : words;
	return short.charAt(0).toUpperCase() + short.slice(1);
}
const withNames = items => items.map(text => ({type: "item", name: labelFrom(text), entries: [text]}));

/** How long the state of a sentence lasts: "turn", "short", "long", or "kept" for one that no rest ends. null without a word about it. */
function timeOf (line) {
	const sentence = withoutLimits(line);
	if (WHILE_KEPT.test(sentence) || AT_A_PLACE.test(sentence)) return "kept";
	if (LONG_TIME.test(sentence)) return "long";
	const rest = sentence.replace(THIS_TURN, "");
	if (rest !== sentence && !A_TIME.test(rest)) return "turn";
	return A_TIME.test(rest) ? "short" : null;
}

/** "You have advantage on Stealth checks while you are in dim light": the player sees the condition at the roll. */
const WHILE_WORDS = /\b(?:while|as long as) [^.,]*/gi;
const isOnlyWhile = line => line.search(WHILE_WORDS) >= 0 && !timeOf(line.replace(WHILE_WORDS, ""));

/** The words that can name the state of another feature: "while in your Starry Form", "when you assume your Form of Dread" */
const NAMES_STATE = /\b((?:while|during|until|as long as|duration of|if you are|when(?:ever)? you (?:use|activate|enter|assume|manifest|take on|transform)|transformed using)\b[^.;]{3,90})/i;

/** "While Bloodied, you have Advantage on attack rolls." */
const LEADING = /^((?:while|when|whenever|if|as long as|once|during|in|against) [^,]{3,120}), (?=your?\b)/i;
/** From such words on, the text is about something that the player starts or uses up. */
const STARTS_USE = /\b(?:as an? (?:[a-z]+ )?(?:action|reaction)|(?:use|take|using) (?:an?|your|this) (?:[a-z]+ )?(?:action|reaction)|expend(?:ing)?|spend(?:ing)?)\b|\b(?:while|when|if|until|unless|once|choose)\b/i;
/** Such words in front of a value say that it does not always count. */
const REPEATS = /\b(?:for each|each time|for the next)\b/i;
/** Behind such words, the time of an effect starts at once. */
const FOR_THE_NEXT = /\bfor the next (?:minute|hour|round)\b/i;
/** A paragraph that starts so goes on with the effect of the one before it. */
const GOES_ON = /^(?:additionally|in addition)\b/i;
/** Behind a list, for what is in the list. */
const EFFECT_LASTS = /^(?:this|the|these) (?:effects?|benefits?|bonus(?:es)?) lasts?\b/i;
const ACTS = /\b(?:as an? (?:bonus |magic )?action|(?:use|take) (?:an?|your|the) (?:bonus |magic )?action to)\b/i;

/** The changes and the notes of a sentence that count only under a condition: all of them are notes. */
function onlyWhen ({changes, notes}, when) {
	const start = when.charAt(0).toLowerCase() + when.slice(1);
	const ofMode = kind => {
		const targets = changes.filter(({mode}) => mode === kind).map(({target}) => target);
		return targets.length ? [{targets, kind, condition: start}] : [];
	};
	const withStart = notes.map(note => ({...note, condition: [note.condition, start].filter(Boolean).join(", ")}));
	return {changes: [], notes: [...ofMode("advantage"), ...ofMode("disadvantage"), ...withStart]};
}

class Reader {
	constructor ({name, entries, names, inner, isClass, readMore}) {
		Object.assign(this, {name, entries, names, inner, isClass, readMore});
		this.found = new Map(); // name of the state -> {name, values, options, ends, rests, lasts}
		this.always = {changes: [], notes: []}; // the rolls that the text changes without a state
		this.isMany = false; // several options can count at the same time
		this.types = null; // the damage types of which the text lets the player choose one before it names the resistance
	}

	/** The state that a sentence names: the rage, or another feature of the character. null for the one of this feature. */
	#stateIn (sentence) {
		if (/\brag(?:e|ing)\b/i.test(sentence) && this.names.includes("Rage")) return "Rage";
		const [, words] = NAMES_STATE.exec(withoutLimits(sentence)) || [];
		return (words && this.names.find(name => name !== this.name && !/^wild shape$/i.test(name) && name.length > 4 && words.includes(name))) || null;
	}

	#stateOf (name) {
		if (!this.found.has(name)) this.found.set(name, {name, values: {}, options: new Map(), ends: null, rests: null, lasts: null});
		return this.found.get(name);
	}

	#add ({values, options}, at) {
		const state = this.#stateOf(at.of || this.name);
		if (at.time === "long" || !state.ends) state.ends = at.time;
		if (at.rests) state.rests = at.rests;
		if (!at.of) state.lasts ??= at.lasts;
		const pick = ({value, label, values: more}) => {
			const option = state.options.get(value) || {value, label, values: {}};
			state.options.set(value, {...option, values: merge(option.values, more)});
		};
		if (options && at.option) {
			for (const option of options) pick({...option, value: `${at.option.value}-${option.value}`, label: `${at.option.label}: ${option.label}`});
		} else if (options) options.forEach(pick);
		else if (at.option) {
			// The player also sees the options that change nothing on the sheet.
			for (const {value, label} of at.option.all) pick({value, label, values: {}});
			pick({value: at.option.value, label: at.option.label, values});
		}
		else merge(state.values, values);
	}

	#readLine (line, at) {
		if (line.length > MAX_SENTENCE) return;
		const {text, isInState} = withoutState(usualWords(line, at));
		// "During that time" is the time that a sentence before it gave.
		const time = SAME_TIME.test(line) && at.time !== "turn" ? at.time || timeOf(line) : timeOf(line);
		if (/\bwild shape\b/i.test(line)) { // the sheet has its own values for a form
			if (ACTS.test(line)) at.isForm = true;
			return;
		}
		const named = this.#stateIn(line);
		this.#readRest(line, at);
		const now = {...at, time: time || at.time, of: named || at.of, lasts: durationIn(line)};
		const inTable = this.isClass && IN_TABLE.test(text) ? tableOptions(this.entries) : [];
		if (inTable.length) {
			this.#add({values: null, options: inTable}, {...now, time: null});
			return;
		}
		const chosen = this.types && HAS_CHOSEN.test(text) ? {values: null, options: this.types} : null;
		const isCounted = isInState || SAME_TIME.test(line) || at.time || at.rests || (at.option && this.isClass) || chosen;
		const found = isCounted && now.time !== "turn" ? chosen || readSentence(text, this.readMore) : null;
		if (found) {
			this.#add(found, {...now, time: now.time || (isInState ? "short" : null)});
			if (/\bone of the following\b/i.test(line)) at.isChoice = true;
			return;
		}
		const isElsewhere = at.time || at.rests || at.option || at.acts || at.isForm || at.isBrew || named;
		if (!isElsewhere && !isInState && !time) this.#readRolls(line);
		else if (!isElsewhere && isOnlyWhile(line)) this.#readRolls(line, {onlyNotes: true});
		if (ACTS.test(line)) at.acts = true;
		if (time) {
			if (!at.time && FOR_THE_NEXT.test(line)) at.nextAt = at.depth;
			at.time = time;
		}
		if (named) at.of = named;
		if (CHOICE.test(line)) at.isChoice = true;
		if (this.readMore && ALL_OF.test(line)) at.isChoice = false;
		at.isOne = ONE_OF.test(line);
		if (FOR_EACH.test(line)) this.isMany = true;
		at.isSome = SOME_OF.test(line) || /^(?:if|based on|depending on)\b.*:$/i.test(line);
		const chooses = CHOOSES.map(form => form.exec(line)).find(Boolean);
		const types = chooses && typesOf(chooses);
		if (types) this.types = typeOptions(types.map(type => [type]));
	}

	/** What counts all the time for a roll, or what the player has to know at a roll. */
	#readRolls (line, {onlyNotes = false} = {}) {
		const text = plain(line);
		const add = ({changes, notes}) => merge(this.always, {changes: onlyNotes ? [] : changes, notes});
		const whole = rollsOf(text);
		if (whole) {
			add(whole);
			return;
		}
		const [start = "", when = ""] = LEADING.exec(text) || [];
		const parts = text.slice(start.length).split(NEXT_PART).map(part => part.trim());
		parts.forEach((part, i) => {
			const before = parts.slice(0, i).join(", ");
			// "All creatures nearby are happy and have advantage" is not about the character.
			if (STARTS_USE.test(before) || REPEATS.test(before) || (/^(?:have|gain|are)\b/i.test(part) && !/^your?\b/i.test(before))) return;
			const rolls = rollsOf(withYou(part));
			if (rolls) add(when ? onlyWhen(rolls, when) : rolls);
		});
	}

	#readRest (line, at) {
		const [, rests] = AT_REST.exec(withoutLimits(line)) || [];
		if (rests && PICKS_AT_REST.test(line)) at.rests = ["short", "long"].filter(kind => lc(rests).includes(kind));
	}

	read (texts, at, depth = 0) {
		if (!Array.isArray(texts) || depth > MAX_DEPTH) return;
		const entries = texts.map(entry => asBlock(entry));
		const isBlock = entry => entry && typeof entry === "object" && (refOf(entry) || (BLOCKS.includes(entry.type) && entry.name));
		const all = entries.filter(isBlock).map(nameOf).filter(label => slug(label)).map(label => ({value: slug(label).slice(0, 60), label}));
		const isList = all.length > 1;
		if (this.readMore && all.filter(({label}) => STAGE.test(label)).length > 1) at.isChoice = true;
		const lasts = entries.some(entry => typeof entry === "string" && sentences(entry).some(line => EFFECT_LASTS.test(line)));
		at.depth = depth;
		at.isBrew ||= isBrew(entries.filter(entry => typeof entry === "string").flatMap(sentences));
		for (const entry of entries) {
			// "For the next hour, ..." is about its own paragraph and the list below it.
			if (at.nextAt === depth && (typeof entry === "string" ? !GOES_ON.test(entry) : isBlock(entry))) Object.assign(at, {time: null, nextAt: null});
			if (typeof entry === "string") {
				if (!depth) at.isForm = false;
				at.acts = Boolean(at.inAct); // a new paragraph is about something else, but a list belongs to the paragraph before it
				for (const line of sentences(inOneSentence(entry)).flatMap(sentence => sentence.split(OWN_STATE))) this.#readLine(line, at);
				continue;
			}
			if (!entry || typeof entry !== "object" || NOT_ABOUT_FEATURE.includes(entry.type)) continue;
			const ref = refOf(entry);
			const hasNoNames = entry.type === "list" && (entry.items || []).every(item => typeof asBlock(item) === "string");
			// Only one of the options counts, so the sheet does not mix them. Of several ones, nobody knows how many.
			const isOneOf = hasNoNames && at.isOne && Boolean(at.time || at.rests);
			if ((at.isSome || at.isOne) && hasNoNames && !isOneOf) continue;
			const own = isOneOf ? withNames(entry.items) : entry.entries ?? entry.items ?? (entry.entry ? [entry.entry] : null);
			const children = ref ? this.inner(ref) : own;
			const label = nameOf(entry);
			const isOption = isList && at.isChoice && isBlock(entry) && slug(label) && !at.option;
			const inAct = !isBlock(entry) && at.acts;
			const inner = {...at, inAct, time: at.time || (lasts ? "short" : null), isChoice: entry.type === "options" || (at.isChoice && !isBlock(entry))};
			this.read(children, {...inner, ...(isOption ? {option: {value: slug(label).slice(0, 60), label, all}} : {})}, depth + 1);
		}
	}
}

const isEmpty = values => !Object.keys(values).length;

/** An option that has options of its own is only there as those. */
const withoutParents = options => options.filter(({value}) => !options.some(option => option.value.startsWith(`${value}-`)));

/** A state for each option, when several options can count at the same time. */
function oneForEach (state) {
	if (!state.options.length) return [state];
	return state.options.map(({label, values}) => ({...state, name: `${state.name}: ${label}`, values: {...state.values, ...values}, options: []}));
}

/**
 * The states of a feature: [{name, values, options, ends, rests, lasts}]. `name` is this feature, or the one whose state the text
 * names. `values` has the fields of `fixedValues` and `changes` with changed rolls. `options` are [{value, label, values}]
 * for what the player picks. `lasts` is a duration of durations.js, or null. `ends` is the rest that ends the state, and
 * `rests` are the rests at which the player picks.
 * `names` are the names of all features of the character. `inner(ref)` gives the entries of a feature that the text
 * names and that has no place of its own, or null. `isClass`: the feature is one of a class. Its options can change what
 * counts at once. The player of a species or a feat chooses such options in the builder. `isActive`: all of the text is about the
 * state, as for a spell or a drink. `readMore(part)` gives the values of forms that only such a text has, or null.
 */
export const readStates = (feature, options) => readLasting(feature, options).states;

/**
 * The same with what counts outside of a state: {states, always}. `always` has the `changes` and the `notes` of `rollsOf`
 * in text-rolls.js.
 */
export function readLasting ({name, entries}, {names = [], inner = () => null, isClass = false, isActive = false, readMore = null} = {}) {
	const reader = new Reader({name, entries, names, inner, isClass, readMore});
	reader.read(entries, {time: isActive ? "short" : null, of: null, rests: null, option: null, isChoice: false});
	const states = [...reader.found.values()].map(state => ({
		...state,
		options: withoutParents([...state.options.values()]),
		ends: state.rests || state.ends === "kept" ? null : state.ends,
		lasts: state.rests || state.ends !== "short" || canGoOn(entries) ? null
			: state.lasts ?? (state.name === name ? featureDuration(entries) : null),
	})).flatMap(state => (reader.isMany ? oneForEach(state) : [state])).filter(state => state.options.length || !isEmpty(state.values));
	return {states, always: reader.always};
}
