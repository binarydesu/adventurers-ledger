// The advantage and the disadvantage that a text gives only for a moment or under a condition that the sheet does not know:
// "You have Advantage on the next attack roll you make before the end of this turn". The sheet shows it as a note for
// rolls, and the player decides. text-rolls.js reads the sentences that always count, and it reads first.
import {plain} from "./state-words.js";
import {rollTargets} from "./text-rolls.js";
import {SKILLS, lc} from "../util.js";

/** Who has it: "you have", "you and your allies have", "doing so gives you". The words behind "on" are the last group. */
const ALSO = "(?: (?:also|can|both|each|all|then|instead|always|now))*";
const GIVES = new RegExp("(?:^|[,;:—] ?|\\b(?:and|but|then|so|that) )"
	+ `(?:you(?: and [^,.]{3,70}?)?${ALSO} (?:have|gain|get|make|(?:can )?give yourself)|[^,;]{0,80}\\b(?:gives?|grants?|granting|giving) you)`
	+ " ((?:dis)?advantage) on (.{5,300})$", "i");
/** "When you make a Charisma (Persuasion) check, you can do so with advantage" */
const THE_ROLL = "(?:it|the (?:check|roll|save|saving throw|attack(?: roll)?))";
const WITH_IT = new RegExp(`^when(?:ever)? you make an? (.{5,120}?), you (?:can )?(?:do so|make ${THE_ROLL}) with ((?:dis)?advantage)\\b(.*)$`, "i");
/** "You make this attack with advantage" */
const THIS_ATTACK = /\byou (?:can )?make (this|that|the) (?:attack|attack roll) with ((?:dis)?advantage)\b/i;

/** "When you make an ability check using any skill in which you have proficiency, you can give yourself advantage on the check" */
const SAME_ROLL = new RegExp(`^${THE_ROLL}(?= before\\b|$)`, "i");
const ROLL_MADE = /\bwhen(?:ever)? you make (?:an?|any) ([^,]{5,120})/i;

/** The words behind the rolls that say when they count. */
export const WHEN = new RegExp(",? (?=(?:against|to|that|made|when|while|if|unless|related|involving|you|caused|imposed|from|of|on|in|provided|whenever|as"
	+ "|within|using|with|until|before|during|by|for|this|directed)\\b)|, (?=which\\b)", "g");
/** The words in front of the sentence that say when it counts. */
const WHEN_FIRST = /^(?:if|when|whenever|while|once|for|during|until|as long as|on a|after|on your next turn|against|within)\b/i;
/** Words at the start of a sentence that say nothing about the roll. */
const OPENING = /^(?:in addition|additionally|also|finally|furthermore), /i;
/** Behind such words, the sentence is about something else. */
export const NEXT = new RegExp(",? as do \\b.*$|, your\\b.*$|,? (?:and|but),? (?:(?:you|they|it|the|each|any|attack rolls|creatures?|its|your|if|when)\\b.*"
	+ "|(?:have|gain|are|can|take)\\b.*)$|;.*$", "i");
const ATTACK_OF = /^(melee|ranged|weapon|melee weapon|ranged weapon|strength-based) attack rolls?$/;
const NEXT_ROLL = /^(?:the|your)(?: (?:first|next))? (.{5,60})$/;

export const inWords = text => (text ? text.trim().charAt(0).toLowerCase() + text.trim().slice(1) : "");

/** The clauses of the start of a sentence that say when it counts: the first one, and the one right before the "you have". */
export function clausesIn (start) {
	const clauses = start.replace(OPENING, "").split(",").map(clause => clause.trim().replace(/^(?:and|but|then) /i, "")).filter(Boolean);
	return [...new Set([clauses[0], clauses.at(-1)])].filter(clause => clause && WHEN_FIRST.test(clause)).map(inWords).join(", ");
}

const SKILL = `(?:${Object.keys(SKILLS).join("|")})`;
/** "Athletics and Acrobatics checks" */
const SKILL_CHECKS = new RegExp(`^(?:all |any |your )?(${SKILL}(?:(?:,? and |,? or |, )${SKILL})*)(?: skill)? checks?$`);
/** The targets of a list of rolls. Homebrew often leaves out the ability of a skill. */
function targetsIn (words) {
	const [, skills] = SKILL_CHECKS.exec(words) || [];
	return skills ? skills.match(new RegExp(SKILL, "g")).map(skill => `skill.${skill}`) : rollTargets(words);
}

/** {targets, kindOf} of the rolls in the words, or null. `kindOf` has the kind of attack or "the next one". */
export function rollsIn (words) {
	const list = lc(words).replace(/\bsaves?\b/g, "saving throws").replace(/\battacks\b/g, "attack rolls")
		.replace(/^((?:your|the) (?:next|first) .{0,20}attack)$/, "$1 roll");
	const attack = ATTACK_OF.exec(list);
	if (attack) return {targets: ["attack"], kindOf: `only ${attack[1].replace(" weapon", "")} attacks`};
	const targets = targetsIn(list) || targetsIn(list.replace(/^(?:the|all|any|every|an?) /, ""));
	if (targets) return {targets, kindOf: null};
	const next = NEXT_ROLL.exec(list);
	const plural = next && (targetsIn(next[1]) || targetsIn(`${next[1]}s`));
	return plural ? {targets: plural, kindOf: /\b(?:next|first)\b/.test(list) ? `only ${list.replace(/^your/, "the")}` : null} : null;
}

/** Without the sentence before it, this says nothing. The note is open then, and the sheet sends the player to the text. */
const POINTS_BACK = /^(?:when|whenever|if|once) you do(?: so| this)?$/i;
const noteOf = ({kind, rolls, conditions}) => {
	const [behind, first] = conditions.map(words => (POINTS_BACK.test(words || "") ? "" : words));
	const condition = [[rolls.kindOf, behind].filter(Boolean).join(" "), first].filter(Boolean).join(", ");
	return {targets: rolls.targets, kind: lc(kind), condition: condition || null, ...(condition ? {} : {isOpen: true})};
};

/** The note of a sentence: {targets, kind, condition, isOpen?}, or null. `isOpen`: the words do not say when it counts. */
export function rollHint (sentence) {
	const line = plain(sentence).replace(OPENING, "");
	const [, rolled, mode, behind] = WITH_IT.exec(line) || [];
	const same = rolled && rollsIn(rolled.replace(/ or an? /g, " or "));
	if (same) return noteOf({kind: mode, rolls: same, conditions: [inWords(behind.replace(NEXT, "").replace(/^,? /, ""))]});
	const own = THIS_ATTACK.exec(line);
	if (own) {
		const kindOf = own[1] === "the" ? null : `only ${lc(own[1])} attack`;
		return noteOf({kind: own[2], rolls: {targets: ["attack", "spellAttack"], kindOf}, conditions: ["", clausesIn(line.slice(0, own.index))]});
	}
	const match = GIVES.exec(line);
	if (!match) return null;
	const first = clausesIn(line.slice(0, match.index));
	const text = match[2].replace(NEXT, "");
	const ends = [...text.matchAll(WHEN)].map(({index}) => index);
	const made = SAME_ROLL.test(text) && ROLL_MADE.exec(line.slice(0, match.index))?.[1];
	const before = made && rollsIn(made.replace(/ using any (?:skill|tool)\b.*$/, ""));
	if (before) return noteOf({kind: match[1], rolls: before, conditions: ["", first]});
	// The longest list of rolls counts: "Strength checks and saving throws with Strength".
	for (const end of [text.length, ...ends]) {
		const rolls = rollsIn(text.slice(0, end));
		if (rolls) return noteOf({kind: match[1], rolls, conditions: [inWords(text.slice(end).replace(/^,? /, "")), first]});
	}
	return null;
}
