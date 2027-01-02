// The abilities that a text gives in words only: "You can see normally in darkness, both magical and nonmagical, to a distance of 120 feet",
// "You understand all spoken languages", "Magic can't put you to sleep", "double the number of hit points it restores". The sheet has no number for
// them, so it shows the words as a note, with the ones that say when they count. moment-values.js has the values of a defense, a sense or a speed.
import {linesIn, plain, timeIn} from "./moment-values.js";
import {inWords} from "./roll-hints.js";
import {lc} from "../util.js";

const SEES = "\\byou(?: can)?(?: also)? ";
/** What the words "see" and "invisible" can have between them. */
const A_CREATURE = "(?:(?:an?|any|all|the|creatures?|objects?|and|within|that|have|has|with|condition|\\d+|feet|of|you|yourself) ){0,12}";
const KNOWS_TONGUES = "(?:(?:speak|read|write|understand|comprehend)(?:,? and |,? or |, | )){1,4}";
/** "…, you instead use the highest number possible for each die", "…, don't roll those dice; instead, use the highest number …". */
const HIGHEST = "[^.]{0,160}[,;] (?:you )?(?:can )?(?:instead,? )?(?<value>use the (?:highest number possible for each [a-z ]{0,10}die"
	+ "|maximum possible result instead of rolling)\\b)";

/**
 * [target, form, isLasting]. The group "value" has the words. With `isLasting`, a sentence that gives it only for a time or an action has no note, because
 * the row of the action says it. The targets are words of their own, so that such a note never stands for a number that the sheet has to have.
 */
const FORMS = [
	// "see in dim light as if it were bright light" is darkvision, and the sheet has its distance.
	["sight", `${SEES}(?<value>see (?:(?:normally|clearly) in|(?:normally |clearly )?through) [^.]{0,30}?(?:dark|dim\\b|obscured)[^.]{0,160})`],
	["sight", `${SEES}(?<value>see ${A_CREATURE}invisible\\b[^.]{0,160})`],
	["sight", `${SEES}(?<value>see into the ethereal plane\\b[^.]{0,80})`],
	["sight", `${SEES}(?<value>see the true form of [^.]{4,200})`],
	["sight", `${SEES}(?<value>see up to \\d+ (?:miles?|feet) away [^.]{4,200})`, true],
	["sight", "\\byou(?: are|'re)(?: also)? (?<value>aware of the (?:location|presence) of [^.]{4,200})"],
	["sight", `${SEES}(?<value>sense the (?:location|presence) of any creatures? [^.]{4,160})`, true],
	["language", `${SEES}(?<value>understand the literal meaning of any [^.]{4,120})`],
	["language", `${SEES}(?:also )?(?<value>(?:read all writing,? and )?${KNOWS_TONGUES}(?:all|any|every)(?: [a-z]+)? languages?\\b[^.]{0,80})`],
	["language", "\\byou (?:have|gain) (?<value>telepathy (?:with|within|out to) [^.]{4,120})"],
	["language", "\\bgrants you (?<value>telepathy (?:for as long as|while|with|within|out to) [^.]{4,120})"],
	// Without a condition, the language is a proficiency.
	["language", "^(?:while|as long as) [^,.]{3,80}, you can (?<value>speak, read,? and write (?!(?:all|any|every|it|them)\\b)[a-z' ]{3,40})$"],
	["magic", "\\b(?<value>the number of (?:[a-z]+ )?spells you can (?:learn and can have prepared|prepare|have prepared) increases by \\d+)$"],
	["hp", "\\b(?<value>your current and maximum hit points are reduced by \\d*d?\\d+)\\b"],
	["language", `${SEES}(?<value>(?:speak|communicate) telepathically (?:to|with) (?!(?:it|them|each other)\\b)[^.]{4,160})`],
	["language", `${SEES}(?<value>telepathically speak to [^.]{4,160})`],
	["language", `${SEES}(?:use [^.]{4,40} to )?(?<value>send telepathic messages to [^.]{4,160})`],
	["language", `${SEES}(?<value>communicate with [^.]{3,60} as if you shared [^.]{2,30}\\blanguage)`],
	["magic", "\\b(?<value>(?:spells and other )?magic(?:al effects)? can(?:'t| neither) "
		+ "(?:put you to sleep|(?:reduce|cause|slow|magically)\\b[^.]{4,160}))"],
	["magic", "\\byou are (?<value>immune to magic that [^.]{4,200})"],
	["magic", "\\b(?:you(?: are|'re)|are) (?:always|constantly|permanently) (?<value>under the effects? of (?:the|an?) [a-z' -]{3,40} spell\\b)"],
	["dice", "\\byou (?:can |may )?(?<value>treat (?:any|a) (?:roll of (?:an? )?)?\\d(?! or lower\\b)(?: or (?:\\d|less))? [^.]{0,80}?\\bas an? \\d+\\b)"],
	["magic", "\\byou (?<value>(?:can't|cannot) be [a-z]+ by magical effects)"],
	["magic", "\\byou are (?<value>immune to the [a-z]+ condition from magical effects)"],
	["dice", "\\byou can choose to take (?<value>an? [-−–]\\d+ penalty to the attack roll(?: for an? [^.,]{4,60})?)"],
	["speed", "\\byou (?:can )?(?<value>move an (?:additional|extra) \\d+ feet (?:when(?:ever)? you take the dash action)?)$"],
	["speed", "\\bwhen(?:ever)? you (?:take|use) the dash action\\b[^.]{0,80}, you (?:can )?(?<value>move an (?:additional|extra) \\d+ feet)"],
	["speed", "\\bwhen(?:ever)? you (?:take|use) the dash action, your speed (?<value>increases by \\d+ feet for that action)"],
	["speed", "\\bduring the first round of each combat, your speed (?<value>is (?:doubled|tripled))"],
	["damage", "^(?<value>the damage die of your [^.]{3,30} is an? d\\d+ (?:rather than|instead of) an? d\\d+)"],
	["damage", "\\bwhen you use [^.,]{3,80}, (?<value>the damage increases to \\d*d\\d+[^.,]{0,60})"],
	["damage", "\\b(?<value>increasing the [a-z]+ damage by \\d*d\\d+)"],
	["damage", "^(?<value>the damage that the creature takes increases by an amount equal to that total)"],
	["dice", "\\byou (?:can )?(?<value>roll \\d*d\\d+ instead of \\d*d\\d+)$"],
	["damage", "\\byou gain (?<value>an? \\+\\d+ bonus to your rage damage)\\b"],
	["damage", "\\bthe attack deals (?<value>(?:one|two) extra di(?:c?e) of its damage)\\b"],
	["damage", "\\byou can (?<value>roll \\d*d\\d+ in place of the normal damage of your unarmed strikes?)\\b"],
	["damage", "\\byou can (?<value>deal your extra sneak attack damage twice, instead of once)\\b"],
	["damage", "^(?<value>reduce the damage die for fall damage from an? d\\d+ to an? d\\d+)"],
	["damage", "^you (?<value>do not take damage for the first \\d+ feet of your fall)"],
	["hp", "^your hit points (?<value>instead (?:change to|become) [^.]{4,60})"],
	["hp", "\\bwhen you are reduced to 0 hit points, you can (?:use this to )?(?<value>instead set your hit points to [^.]{4,60})"],
	["hp", ", (?<value>increase the number of temporary hit points you gain by \\d+)"],
	["initiative", "\\byou can (?:expend it to )?give yourself(?: and your allies)? (?<value>advantage on that initiative roll)"],
	["hitDice", "\\b(?<value>double the number of hit points (?:it restores|restored)\\b)"],
	["hp", `\\bdice to restore hit points\\b${HIGHEST}`],
	["hitDice", `\\bhit (?:point )?dice\\b${HIGHEST}`],
	["damage", `\\b(?:damage roll|poison damage|to determine the damage)\\b${HIGHEST}`],
	// Most rolls of a d20 are notes of text-rolls.js.
	["save", "\\byou can (?<value>reroll a saving throw that you fail)\\b"],
	["attack", "\\bmiss(?:es)? (?:a|the|with)\\b[^.]{0,80}, you can (?<value>(?:reroll|roll) (?:it|the attack(?: roll)?)(?: again)?(?: with advantage)?)"],
	["attack", "\\byou can (?:each )?(?<value>reroll a single missed [a-z ]{0,20}attack roll(?: once per turn)?)\\b"],
	["damage", "\\byou can (?<value>reroll (?:(?:one|two|up to [a-z]+|any number)(?: of)? )?(?:the |your )?(?:attack's |weapon's |spell's )?damage dice)\\b"
		+ "(?!,? and use either)"],
	["initiative", "\\bwhen you roll initiative, you can (?<value>reroll the (?:check|roll))\\b"],
	["check", "^after failing [^.]{5,120}, you can (?<value>reroll the check and take the higher result)"],
	["dice", "\\bwhen you roll [^.]{5,60}?,? you can (?<value>reroll the result and choose the (?:lower|higher) number)"],
	["dice", "\\b(?:damage die|hit die|die for your [a-z ]{3,30} feature|(?:feed|martial arts) die|die to determine the)\\b[^.]{0,160}, you can "
		+ "(?<value>reroll the die(?: if it rolls an? \\d(?: or \\d)?)?)\\b"],
	["hitDice", "\\byou (?:also )?(?<value>regain (?:\\d+|an) (?:additional|extra) hit points? "
		+ "(?:per|for (?:each|every)) hit (?:point )?di(?:c?e)\\b[^.]{0,40})"],
	["hitDice", "\\byou (?<value>regain hit points equal to the maximum roll of the dice\\b[^.]{0,60})"],
	["hitDice", "\\byou can (?<value>expend a number of (?:your )?hit (?:point )?dice equal to [^.,]{4,60})"],
	["hitDice", "\\byou can (?<value>roll the (?:hit )?(?:point )?die twice and use the higher roll)"],
].map(([target, form, isLasting = false]) => [target, new RegExp(form, "i"), isLasting]);

/** Behind such words, the sentence gives something else. */
const OTHER_VALUE = /,? (?:and|but) (?:you\b|your\b|creatures?\b|it\b|they\b|have\b|are (?:immune|able)\b|(?:dis)?advantage\b).*$|, (?:turning|granting|allowing|which)\b.*$/i;
/** "If you can see invisible creatures", "a creature that you can see within": no ability. */
const IS_CONDITION = /\b(?:if|when|whenever|unless|(?<!so )that|whom|which|where|while|because)(?: only)?$/i;
/** The speech or the eyes of somebody else. */
const OF_OTHERS = /\b(?:target|creature|ally|companion|familiar|homunculus|wearer)s? (?:can|who|has|have)$/i;

/** In a sentence before the ability, only a state counts for it: "While wearing the crown, you gain the following benefits:" */
const STATE = /^(?:while|during|for (?!each\b)|until|as long as|so long as)\b/i;
/** "While you wear this ring, difficult terrain doesn't cost you extra movement": the state ends before the other value. */
const OTHER_START = /, (?:difficult terrain|don't roll (?:those|the) dice)\b.*$/i;
const FROM_LEVEL = /^(?:starting|beginning) at \d+(?:st|nd|rd|th) level, /i;
const IF_YOU_DO = /^if you do, /i;
function conditionOf (written, before) {
	const start = written.replace(FROM_LEVEL, "");
	const own = timeIn(start, [], "");
	const around = own ? null : timeIn(start, before, "");
	// "If you do, your hit points are reduced": the sentence before says what the player does.
	const isOfAct = IF_YOU_DO.test(start);
	return (own || (isOfAct || STATE.test(around || "") ? around : null))?.replace(OTHER_START, "") || null;
}

function notesOf ({line: written, before}) {
	const line = plain(written);
	const notes = [];
	for (const [target, form, isLasting] of FORMS) {
		const match = form.exec(line);
		if (!match) continue;
		const start = line.slice(0, match.index + match[0].length - match.groups.value.length);
		const ahead = line.slice(0, match.index).trim();
		if (IS_CONDITION.test(ahead) || OF_OTHERS.test(ahead)) continue;
		const value = match.groups.value.replace(OTHER_VALUE, "").trim();
		const condition = conditionOf(start, before);
		if (isLasting && condition) continue;
		notes.push({targets: [target], kind: "gets", value: inWords(value), condition});
	}
	return notes;
}

const known = new WeakMap();
/** The abilities in words of a text, as notes of the sheet: [{targets, kind: "gets", value, condition}]. */
export function wordValuesIn (entries) {
	if (!Array.isArray(entries)) return [];
	if (!known.has(entries)) {
		const notes = linesIn(entries).flatMap(notesOf);
		known.set(entries, [...new Map(notes.map(note => [lc(note.value), note])).values()]);
	}
	return known.get(entries);
}
