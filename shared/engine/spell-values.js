// What a spell gives to the creature that it affects, when only its text says it: "The target gains a Fly Speed of 60
// feet." The table SPELL_EFFECTS of curated.js counts first. This module makes the other spells of the books, of partner
// content and of homebrew ready for the same readers as the states of a feature.
import {BOLD_NAME, readStates} from "./text-states.js";
import {MAX_DEPTH, sentences} from "./feature-text.js";
import {spellSentence} from "./spell-sentences.js";

const CREATURE = "(?:(?:the|each|that|an|a|any|one|all|another|you and(?: any)?) )?(?:(?:affected|willing|friendly|nonhostile|chosen|warded|cursed|allied) )*"
	+ "(?:target|creature|recipient|subject)s?"
	+ "(?: you (?:touch|choose)| of your choice| (?:in|within|inside) the (?:aura|area|sphere|emanation)| (?:within|in) (?:it|range)"
	+ "| affected by (?:this|the) spell| (?:holding|wearing|carrying|wielding) (?:the|this|these) [a-z]{3,12}| you designate"
	+ "| that fails? (?:its|the|this) sav(?:e|ing throw)| (?:that (?:you can see|is|are) )?within \\d+ feet of you)*(?: \\(including you(?:rself)?\\))?";
const VERBS = {
	__proto__: null, gains: "gain", gain: "gain", has: "have", have: "have", is: "are", are: "are", adds: "add", add: "add", subtracts: "subtract",
	subtract: "subtract", takes: "take", take: "take", suffers: "suffer", suffer: "suffer",
};
const VERB = `(${Object.keys(VERBS).join("|")})`;
/** Words around a value that say nothing about it: [words, others]. */
const FRAME = [
	[/^(?:on|with) a fail(?:ed save|ed saving throw|ure), (?:it|they) (?=(?:has|have|is|are|gains?|subtracts?|suffers?) )/i, "the target "],
	[/^(?:on|with) a fail(?:ed save|ed saving throw|ure), /i, ""],
	[/,? and (?:it|they|the target|that creature) (?:can't|cannot)\b[^.]*/gi, ""],
	[/[,;]? and (?:it|they|the target|that creature) can (?:also )?(?:move|breathe|hide)\b[^.]*/gi, ""],
	[/,? and (?:can't|cannot) (?:be surprised|gain)\b[^.]*/gi, ""],
	[/^(?:when (?:it|the target) does so|while (?:another|the) creature (?:holds|carries|wears) (?:the|this) [a-z]+), /i, ""],
	[/^(?:in addition|additionally|also|furthermore|moreover), /i, ""],
	[/^(?:for the duration(?: of (?:the|this) spell)?|for the spell's duration|during (?:this|that) time|until (?:the|this) spell ends|while (?:the spell lasts|in (?:the|that) (?:aura|area|emanation)|affected by this spell|(?:it|the (?:target|creature)) is (?:cursed|affected)(?: in this way)?)), /i, ""],
	[/\b(strength|dexterity|constitution|intelligence|wisdom|charisma) saves\b/gi, "$1 saving throws"],
	[/,? and a new attack action\b.*$/i, ""],
	[/ (?:for|until) the (?:spell's duration|spell ends|duration(?: of (?:the|this) spell)?)(?=[.,]|$)/gi, ""],
];
/** The same without the parts of a sentence about the creature: ", the target has disadvantage on attack rolls". */
const ONLY_CASTER = [
	...FRAME,
	[new RegExp(`,(?: and)? ${CREATURE} (?:also |can |must )*${VERB}\\b[^.,]*`, "gi"), ""],
	[/,? and the first time\b.*$/i, ""],
];
/** [other words for the creature, the words of a feature]. */
const WORDING = [
	...FRAME,
	[/^increase your speed by (?=\d)/i, "your speed increases by "],
	[/^you can choose yourself or [^.,]{5,60} to have /i, "you have "],
	[new RegExp(`\\b${CREATURE} can(?:'t|not) [^.,]{3,50} and (have|has|gains?) `, "gi"), (_, verb) => `you ${VERBS[verb.toLowerCase()]} `],
	[/(?<=\bbonus to )their (?=ac\b|armor class\b)/gi, "your "],
	[/,? and makes ([a-z() ]{4,40} checks) with (advantage|disadvantage)\b/gi, ", and you have $2 on $1"],
	[/\bimmune to all damage types except\b/gi, "immune to all damage except"],
	[/\bimmune to all but (?=[a-z, ]{4,60} damage\b)/gi, "immune to all damage except "],
	// Two creatures: the one with the better half has the effect.
	[/(\b(?:that|the) creature has advantage on [^.]{5,90}?), and you have disadvantage on [^.]*/gi, "$1"],
	[/\bthe (?:target|creature)'s speed doubles\b/gi, "your speed is doubled"],
	[/,? and creatures that make opportunity attacks\b.*$/i, ""],
	[/;(?= it (?:has|gains|is|can)\b)/gi, ", and"],
	[/\byou or (?:one|a) willing creature [^.,]{0,60}? has\b/gi, "you have"],
	[/\byou and (?:your allies|(?:all |each |any )?(?:friendly |allied )?creatures?(?: of your choice)?(?: within \d+ feet of you)?) (have|gain)s?\b/gi, "you $1"],
	[/\bcreatures of your choice in the emanation have\b/gi, "you have"],
	[/^granting it /i, "you gain "],
	[/^(?:.{5,140}), granting it (?=an? \+\d)/i, "you gain "],
	[new RegExp(`\\b${CREATURE} (?:also |can |must )*${VERB}\\b`, "gi"), (_, verb) => `you ${VERBS[verb.toLowerCase()]}`],
	[/\byou have its walking speed increased by (\d+ feet)[^.,]*/gi, "your walking speed increases by $1"],
	[/\byou have ((?:dis)?advantage) on ([^.,]{4,60} (?:checks|rolls|throws)) and on (?=[^.,]{4,60} (?:checks|rolls|throws)(?:[.,]|$))/gi,
		"you have $1 on $2, and you have $1 on "],
	[new RegExp(`\\b${CREATURE}'s(?= (?:walking )?speed\\b)`, "gi"), "your"],
	[/\b(?:the target|that creature|the creature)'s\b/gi, "your"],
];

/** The same creature later in the sentence: "you have resistance to cold damage, and its speed increases", "and gains" */
const STILL_IT = [
	[/\bit (?:also |can |must )*(gains|has|is|adds?|subtracts?|takes|suffers)\b/gi, (_, verb) => `you ${VERBS[verb.toLowerCase()]}`],
	[/\band (?:also |can |must )*(gains|has|is|adds?|subtracts?|suffers)\b/gi, (_, verb) => `and ${VERBS[verb.toLowerCase()]}`],
	[/\bits (?=(?:walking )?speed\b|ac\b|armor class\b|reach\b|(?:weapon |melee |ranged )*attacks?\b|attack rolls|saving throws|ability checks|hit point maximum)/gi, "your "],
];
const replaceAll = (text, wording) => wording.reduce((words, [form, by]) => words.replace(form, by), text);

const NEXT_TURN = "(?:until|before) the (?:start|end) of (?:your|its|their|the (?:target|creature|caster)'s|that creature's) next turn";
const UNTIL_NEXT_TURN = new RegExp(`,? \\b${NEXT_TURN}|^${NEXT_TURN}, `, "gi");
/** The last part of a sentence that names the next turn, or the whole sentence. */
const FOR_A_TURN = new RegExp(`(?:^|, )[^,]*\\b${NEXT_TURN}\\b.*$`, "i");

/** "With at least one stone remaining, you have half cover": only a part of the time. */
const FOR_A_PART = /^with (?:all|at least|only|one|two|three|\d)\b/i;

/** "It" is the creature only behind the words for the creature. */
function rewordLine (line) {
	const text = replaceAll(line, WORDING);
	const start = text.search(/\b(?:you (?:gain|have|are|add|subtract|take|suffer)|your (?:walking )?(?:speed|ac|hit point maximum))\b/i);
	const all = start < 0 ? text : text.slice(0, start) + replaceAll(text.slice(start), STILL_IT);
	return all.charAt(0).toUpperCase() + all.slice(1);
}

/** "An affected creature's speed is halved." This goes on with the effect of the sentence before it. */
const GOES_ON = /^(?:an|the|each|any) affected (?:creature|target)\b/i;

/** The sentences without what is over at the next turn. */
function withoutTurns (lines) {
	let isOver = false;
	return lines.map(line => {
		if (isOver && GOES_ON.test(line)) return "";
		const rest = line.replace(FOR_A_TURN, "");
		isOver = rest !== line;
		return rest;
	});
}

/** What says that "it" at the start of the next sentence is the creature: "The target can't stand heavy clothing.", "You touch a willing creature." */
const NAMES_CREATURE = new RegExp(`^${CREATURE}\\b(?!'s )|\\bwilling creature\\b|\\bchoose (?:a|one) creature\\b`, "i");
const IT_GETS = new RegExp("^it (?:also |grows [^.,]{3,40} and )?(has|gains|is) (?=an? (?:fly|flying|swim|swimming|climb|climbing|burrow|burrowing) speed\\b"
	+ "|(?:resistance|immunity|vulnerability|(?:dis)?advantage)\\b|immune to\\b)", "i");
/** The sentences with the creature in place of "it". */
function withCreature (lines) {
	let isCreature = false;
	return lines.map(line => {
		const all = replaceAll(line, FRAME);
		isCreature = NAMES_CREATURE.test(all) || (isCreature && /^it\b/i.test(all));
		return isCreature && IT_GETS.test(all) ? all.replace(IT_GETS, "the target $1 ") : line;
	});
}

/** Some data has no period in front of the next sentence: "a +1 bonus to AC As a bonus action, it can …" */
const NO_PERIOD = /(?<=\b(?:[a-z]{2,}|AC|\d)) (?=(?:As an? (?:bonus )?(?:action|reaction)|In addition|Until|When|While|If|The (?:spell|target)|An affected)\b)/g;

/** The text in the words of a feature. The name of an option in bold stays. `reader` is {isShort, isOwn}, see readSpell. */
function reword (text, {isShort, isOwn}) {
	const [name = ""] = BOLD_NAME.exec(text) || [];
	const all = withCreature(sentences(text.slice(name.length).replace(NO_PERIOD, ". ")));
	const lines = isShort ? all.map(line => line.replace(UNTIL_NEXT_TURN, "")) : withoutTurns(all);
	return name + lines.filter(line => line && !FOR_A_PART.test(line)).map(line => (isOwn ? replaceAll(line, ONLY_CASTER) : rewordLine(line))).join(" ");
}

const isNamed = entry => Boolean(entry?.name && Array.isArray(entry.entries));
/**
 * Some data has the second form of a spell inside the first one. When the text in front names both, they stand side by side:
 * "You choose one of the following forms: Scholar or Warrior."
 */
function liftForms (entries) {
	const intro = entries.filter(entry => typeof entry === "string").join(" ");
	const isForm = entry => isNamed(entry) && intro.includes(entry.name);
	return entries.flatMap(entry => {
		const inner = isForm(entry) ? entry.entries.filter(isForm) : [];
		return inner.length ? [{...entry, entries: entry.entries.filter(one => !inner.includes(one))}, ...inner] : [entry];
	});
}

function rewordAll (entry, reader, depth = 0) {
	if (typeof entry === "string") return reword(entry, reader);
	if (!entry || typeof entry !== "object" || depth > MAX_DEPTH) return entry;
	if (Array.isArray(entry)) return liftForms(entry).map(child => rewordAll(child, reader, depth + 1));
	const inner = field => (entry[field] ? {[field]: rewordAll(entry[field], reader, depth + 1)} : {});
	return {...entry, ...inner("entries"), ...inner("items"), ...inner("entry")};
}

const LONG = {minute: 480, hour: 8, day: 1};
/** The data calls the duration "special" or "instantaneous", and the text says how long the effect lasts. */
const LASTS = /\b(?:(?:lasts?|lasting) for \d+ (?:minute|hour)|ends after \d+ (?:minute|hour)|(?:while|as long as) (?:the|this) spell lasts|(?:the|this) spell's duration|for the duration)/i;
const saysHowLong = ({entries}) => LASTS.test(JSON.stringify(entries));
const lastsLong = ({type, duration}) => type === "permanent" || (duration && Number(duration.amount) >= (LONG[duration.type] || Infinity));

const isWorse = ({mode, dice, value}) => (mode ? mode === "disadvantage" : String(dice ?? value).startsWith("-"));
/** Whether a spell only weakens the creature. */
function isHarmful ({changes = [], ...values}) {
	const {rules = [], vulnerable = [], notes = [], ...good} = values;
	if (Object.values(good).some(list => (Array.isArray(list) ? list.length : list))) return false;
	const isSlower = rule => rule.speedTimes < 1 && Object.keys(rule).length === 1;
	const all = [...changes.map(isWorse), ...rules.map(isSlower), ...notes.map(({kind}) => kind === "disadvantage"), ...vulnerable.map(() => true)];
	return all.length > 0 && all.every(Boolean);
}

/** Whether the spell makes something better and something worse. */
function isMixed ({values, options}) {
	const isBad = ({notes = [], changes = []}) => notes.some(({kind}) => kind === "disadvantage") || changes.some(isWorse);
	return [values, ...options.map(option => option.values)].some(one => isBad(one) && !isHarmful(one));
}

const isEmpty = ({values, options}) => !options.length && !Object.keys(values).length;

/**
 * The state that the text gives, or undefined. `isShort`: the spell lasts for a round. In another spell, what ends at the next
 * turn is over too soon for a switch. `isOwn`: only what the text says about the caster ("you") counts.
 */
const readSpell = ({name, entries}, isShort, isOwn = false) => (
	readStates({name, entries: rewordAll(entries, {isShort, isOwn})}, {isActive: true, readMore: spellSentence})[0]
);

/** "The target takes a -2 penalty to AC, and you gain a +2 bonus to AC": the two are not the same creature, so the caster counts. */
function readForOne (spell, isShort) {
	const state = readSpell(spell, isShort);
	if (!state || !isMixed(state)) return state;
	const own = readSpell(spell, isShort, true);
	return own && !isEmpty(own) ? own : state;
}

const cache = new WeakMap();
/**
 * The effect of a spell in the form of SPELL_EFFECTS: {changes, values, options, long, harmful}, or null. `options` are the ones of
 * readStates.
 */
export function spellValues (spell) {
	if (!spell || !Array.isArray(spell.entries)) return null;
	if (cache.has(spell)) return cache.get(spell);
	const durations = Array.isArray(spell.duration) ? spell.duration : [];
	const isShort = durations.every(({type, duration}) => type === "timed" && duration?.type === "round");
	const isTimed = durations.some(({type}) => type === "timed" || type === "permanent") || saysHowLong(spell);
	const state = isTimed ? readForOne(spell, isShort) : undefined;
	const {changes = [], ...values} = state?.values || {};
	const harmful = Boolean(state) && isHarmful(state.values);
	// The DM knows what weakens an enemy for a round.
	const isEffect = state && !(harmful && isShort);
	const hit = isEffect ? {changes, values, options: state.options, long: durations.some(lastsLong), ...(harmful ? {harmful} : {})} : null;
	cache.set(spell, hit);
	return hit;
}
