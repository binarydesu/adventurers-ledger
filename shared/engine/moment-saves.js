// The saving throws that a text makes others roll, with the DC of this character: "When you hit a creature, it must succeed
// on a Constitution saving throw (DC 8 plus your Proficiency Bonus and Strength modifier)". A feature with a row in
// "Actions" has the DC there. For all others the sheet shows it as a note with the words that say when it counts.
import {ABILITY} from "./ability-words.js";
import {MAX_DEPTH, sentences} from "./feature-text.js";
import {linesIn, plain, timeIn} from "./moment-values.js";
import {inWords} from "./roll-hints.js";
import {dcIn, ownDc} from "./text-numbers.js";
import {displayName, lc} from "../util.js";

/** "A successful DC 12 Dexterity saving throw halves the damage" */
const RESISTED = new RegExp(`^an? (?:successful )?dc \\d{1,2} (?<ability>${ABILITY}) (?:saving throw|save) `
	+ "(?:halves|negates|ends|avoids)\\b", "i");
/** "make a DC 15 Strength or Dexterity saving throw", "succeed on a Wisdom save". */
const FORCED = new RegExp(`\\b(?<verb>makes?(?: on)?|succeeds?(?: on| at)?|succeeding on|attempts?|rolls?|passe?s?) `
	+ `(?:an? |its |their )?(?:dc \\d{1,2} |successful )?(?<ability>(?:${ABILITY})(?:,? or (?:${ABILITY}))?) (?:saving throws?|saves?)\\b`, "i");
/** The character rolls: "you must make a", "before you make a". Or somebody rolls anyway: "when a creature makes a", "the next time it makes". */
const NOT_FORCED = new RegExp("(?<!\\b(?:of|to|near|than|from|around|with) )\\byou"
	+ "(?: (?:must|can|may|have to|need to|then|also|immediately|first|instead|each|or [a-z ]{2,30}))* $"
	+ "|\\b(?:when|whenever|if|time|before|after|while|until|(?<!\\b(?:in|within|inside|of|on|from|near|entering|enters|to) )that) "
	+ "(?!you\\b|(?:creature|target|attacker|enemy)\\b)(?:[a-z'-]+ ){0,7}(?<!\\bmust )$"
	+ "|\\b(?:when|whenever|if|who|that) (?:(?:an? |the |any )(?:[a-z]+ )?)?must $|\\b(?:helps?|lets?|allows?) [^.,]{0,40}$"
	+ "|\\b(?:the|its) (?:wielder|wearer|user|bearer|owner) (?:must )?$"
	+ "|\\badvantage\\b[^.]*$", "i");
/** "If the creature succeeds on a Charisma saving throw against your spell save DC, this effect fails" */
const AGAINST_YOURS = /^ against your (?:[a-z]+ ){0,3}save dc\b/i;
/** "each creature in the line must" in the last part of the words before the saving throw, also behind "force". */
const ROLLER = new RegExp("^(?:.*\\b(?:forces?|causes?|forcing|causing|requires?) )?(?<who>(?:an?|any|each|every|all|the|one|that|another) [^,;]{3,90}?)"
	+ "(?: (?:must|can|may|has to|have to|needs? to|then|also|immediately|first|to|both|instead|either))*$", "i");
/** Such words say nothing that the player does not know already. */
const ONLY_TARGET = /^(?:the|that|an?) (?:target|creature)(?:'s| of the attack| you hit)?$/i;
/** "at the end of its turns, it can", "if the target has blood, it must" */
const WHO = "(?:it|they|them|the (?:target|creature)|each (?:creature|target)[^,]{0,60}|one target[^,]{0,40}|all [^,]{3,60}?)";
const DANGLES = new RegExp("(?:^|, |,? and )(?:(?:forc|caus)ing |forces? |causes? )?" + WHO
	+ "(?: (?:can|must|may|then|also|first|immediately|to))*$", "i");
/** "each creature in the area takes 2d6 cold damage and must" */
const OTHER_ACT = / (?:to )?(?:takes?|must be|is|are) .*(?: and|,)$/i;
/** "unless they succeed", "it can resist the effect by succeeding" */
const WAY_OUT = /,? (?:unless (?:it|they)|(?:it|they) can resist [a-z ]{3,30} by) ?$/i;
/** "the trap activates and each creature" */
const OTHER_ACTOR = /^the [a-z ]{3,30} activates and (?=(?:the|each|every) )/i;
const MAX_CONDITION = 200;

/** Who rolls, as "for each creature in that area", or null for the target that the sentence named before. */
function rollerIn (start) {
	const {who} = ROLLER.exec(start.trim().split(/, (?!or\b)/).at(-1))?.groups || {};
	const only = who?.replace(OTHER_ACT, "").replace(OTHER_ACTOR, "");
	return only && !ONLY_TARGET.test(only) ? `for ${inWords(only)}` : null;
}

function noteOf ({line: written, before}, dc) {
	const line = plain(written);
	const match = FORCED.exec(line) || RESISTED.exec(line);
	if (!match) return null;
	const start = line.slice(0, match.index);
	const isAgainstYours = AGAINST_YOURS.test(line.slice(match.index + match[0].length)) && !/\byou\b/i.test(start);
	if (!isAgainstYours && NOT_FORCED.test(start)) return null;
	const value = `${match.groups.ability.replace(/[a-z]{4,}/gi, word => displayName(lc(word)))} save DC ${dc}`;
	const [time, roller] = [timeIn(start.replace(WAY_OUT, ""), before, "")?.replace(DANGLES, ""), rollerIn(start)];
	const said = [time, time && roller && lc(time).includes(lc(roller.slice(4))) ? null : roller].filter(Boolean);
	const condition = [said.join(", "), ...said].find(words => words && words.length <= MAX_CONDITION) || null;
	return {targets: ["dc"], kind: "gets", value, condition};
}

/**
 * The saving throws in the entries of a feature, as notes of the sheet: [{targets, kind: "gets", value, condition}]. `about` is
 * the one of text-numbers.js. `usual` is the DC that another feature of the class gives for all of them, or null.
 */
export function momentSavesIn (entries, about, usual = null) {
	if (!Array.isArray(entries)) return [];
	const lines = linesIn(entries);
	const dcs = lines.map(({line}) => dcIn(line, about));
	// "The DC for this saving throw is 8 plus": the sentence behind it, or the one before it.
	const dcFor = i => dcs[i] || dcs.slice(i).find(Boolean) || dcs.slice(0, i).reverse().find(Boolean) || usual;
	const notes = lines.map((line, i) => (dcFor(i) ? noteOf(line, dcFor(i)) : null)).filter(Boolean);
	// "The target makes the save again at the end of its turns" is the same one.
	return [...new Map(notes.reverse().map(note => [note.value, note])).values()].reverse();
}

/** "If a maneuver requires a saving throw, the DC equals", "Some of your ki features require your target to make a saving throw". */
const FOR_ALL = /\b(?:requires?|calls? for) (?:your target to make )?(?:an? )?saving throws?\b|\bsav(?:e|ing throw) dc for (?:this and all other|any of your|all of your|all) (?:features|powers)\b/i;
/** The sentences of all parts of a text, also of a box with the techniques of a subclass. */
function allLines (node, depth = 0) {
	if (typeof node === "string") return sentences(node);
	if (!node || typeof node !== "object" || depth > MAX_DEPTH) return [];
	return (Array.isArray(node) ? node : [node.entries, node.items, node.entry]).flatMap(part => allLines(part, depth + 1));
}

/** The DC that the text of a feature gives for the other features of its kind, as "14", or null. */
export function usualDcIn (entries, about) {
	const lines = allLines(entries);
	const at = lines.findIndex(line => FOR_ALL.test(line));
	if (at < 0) return null;
	return lines.slice(at, at + 2).map(line => dcIn(line, about)).find(Boolean) || ownDc(entries, about);
}
