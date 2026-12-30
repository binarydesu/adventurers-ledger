// What a spell gives to the creature that it affects, when only its text says it: "The target gains a Fly Speed of 60
// feet." The table SPELL_EFFECTS of curated.js counts first. This module makes the other spells of the books, of partner
// content and of homebrew ready for the same readers as the states of a feature.
import {BOLD_NAME, readStates} from "./text-states.js";
import {MAX_DEPTH, sentences} from "./feature-text.js";

const CREATURE = "(?:the|each|that|an|a|any|one) (?:(?:affected|willing|friendly|nonhostile|chosen|warded) )*(?:target|creature|recipient)s?"
	+ "(?: you (?:touch|choose)| of your choice| in the (?:aura|area)| within the (?:aura|area)| within \\d+ feet of you)*(?: \\(including you\\))?";
const VERBS = {__proto__: null, gains: "gain", gain: "gain", has: "have", have: "have", is: "are", are: "are"};
/** [other words for the creature, the words of a feature]. */
const WORDING = [
	[/^(?:for the duration|until the spell ends|while (?:the spell lasts|in (?:the|that) (?:aura|area|emanation)|affected by this spell)), /i, ""],
	[/ (?:for|until) the (?:spell's duration|spell ends|duration)(?=[.,]|$)/gi, ""],
	[/\byou or (?:one|a) willing creature [^.,]{0,60}? has\b/gi, "you have"],
	[/\byou and your allies have\b/gi, "you have"],
	[new RegExp(`\\b${CREATURE} (?:also )?(gains?|has|have|is|are)\\b`, "gi"), (_, verb) => `you ${VERBS[verb.toLowerCase()]}`],
	[/\b(?:the target|that creature|the creature)'s\b/gi, "your"],
];

/** The same creature later in the sentence: "you have resistance to cold damage, and its speed increases", "and gains" */
const STILL_IT = [
	[/\bit (?:also )?(gains|has|is)\b/gi, (_, verb) => `you ${VERBS[verb.toLowerCase()]}`],
	[/\band (?:also )?(gains|has|is)\b/gi, (_, verb) => `and ${VERBS[verb.toLowerCase()]}`],
	[/\bits (?=(?:walking )?speed\b|ac\b|armor class\b|reach\b)/gi, "your "],
];
const replaceAll = (text, wording) => wording.reduce((words, [form, by]) => words.replace(form, by), text);

/** "It" is the creature only behind the words for the creature. */
function rewordLine (line) {
	const text = replaceAll(line, WORDING);
	const start = text.search(/\byou (?:gain|have|are)\b/i);
	const all = start < 0 ? text : text.slice(0, start) + replaceAll(text.slice(start), STILL_IT);
	return all.charAt(0).toUpperCase() + all.slice(1);
}

/** The text in the words of a feature. The name of an option in bold stays. */
function reword (text) {
	const [name = ""] = BOLD_NAME.exec(text) || [];
	return name + sentences(text.slice(name.length)).map(rewordLine).join(" ");
}

function rewordAll (entry, depth = 0) {
	if (typeof entry === "string") return reword(entry);
	if (!entry || typeof entry !== "object" || depth > MAX_DEPTH) return entry;
	if (Array.isArray(entry)) return entry.map(child => rewordAll(child, depth + 1));
	const inner = field => (entry[field] ? {[field]: rewordAll(entry[field], depth + 1)} : {});
	return {...entry, ...inner("entries"), ...inner("items"), ...inner("entry")};
}

const LONG = {minute: 480, hour: 8, day: 1};
const lastsLong = ({type, duration}) => type === "permanent" || (duration && Number(duration.amount) >= (LONG[duration.type] || Infinity));

const cache = new WeakMap();
/**
 * The effect of a spell in the form of SPELL_EFFECTS: {changes, values, options, long}, or null. `options` are the ones of
 * readStates.
 */
export function spellValues (spell) {
	if (!spell || !Array.isArray(spell.entries)) return null;
	if (cache.has(spell)) return cache.get(spell);
	const durations = Array.isArray(spell.duration) ? spell.duration : [];
	const isTimed = durations.some(({type}) => type === "timed" || type === "permanent");
	const [state] = isTimed ? readStates({name: spell.name, entries: rewordAll(spell.entries)}, {isActive: true}) : [];
	const {changes = [], ...values} = state?.values || {};
	const hit = state ? {changes, values, options: state.options, long: durations.some(lastsLong)} : null;
	cache.set(spell, hit);
	return hit;
}
