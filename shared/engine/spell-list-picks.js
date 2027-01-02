// The spells that a text lets the player learn from the list of another class: "You learn one cantrip of your choice from the
// Artificer, Cleric, or Wizard spell list", "choose a level 1 spell from the Warlock spell list. You always have it prepared."
import {READING, blocksOf} from "./feature-text.js";
import {numberOf} from "./number-words.js";
import {lc} from "../util.js";

const COUNT = "(?:any )?(?<count>an?|one|two|three)";
const LISTS = "(?:any|the (?<lists>[a-z]+(?:(?:, |,? or |,? and )[a-z]+)*)) spell lists?";
const KIND = "(?<kind>cantrips?|"
	+ "(?:level (?<level>\\d)|(?<ordinal>\\d)(?:st|nd|rd|th)-level) spells?|"
	+ "spells? of (?:level (?<up>\\d)|(?<upTo>\\d)(?:st|nd|rd|th) level) or lower|spells?)";
const FORMS = [
	`^(?:in addition, )?you (?:learn|know|gain|prepare) ${COUNT} ${KIND}(?: of your choice)? from ${LISTS}(?<rest>.*)$`,
	`^(?:in addition, )?choose ${COUNT} ${KIND} from ${LISTS}(?<rest>.*)$`,
	`^(?:in addition, )?you learn ${COUNT} ${KIND} of your choice. these spells can come from ${LISTS}(?<rest>.*)$`,
].map(form => new RegExp(form));
/** Only then does a sentence with "choose" give the spell for good. */
const KEEPS = /\byou always have (?:it|the spell|that spell|them) prepared\b|\badd (?:it|the spell) to your spellbook\b/;
const IS_PREPARED = /\byou always have (?:it|the spell|that spell|them) prepared\b|^(?:in addition, )?you prepare\b/;
const NEEDS_RITUAL = /\bmust have the ritual tag\b/;
const OF_OWN_LEVEL = /\bof a level (?:you can cast|for which you have spell slots)\b/;

const range = (from, to) => Array.from({length: to - from + 1}, (_, i) => from + i);
/** The levels of the spells, for a character with slots up to `slotLevel`. */
function levelsOf ({kind, level, ordinal, up, upTo}, slotLevel) {
	if (kind.startsWith("cantrip")) return [0];
	if (level || ordinal) return [Number(level || ordinal)];
	return slotLevel ? range(1, Math.min(Number(up || upTo) || 9, slotLevel)) : [];
}

/** Two sentences that only together say which spells: "You learn two spells of your choice. These spells can come from ..." */
const joined = lines => lines.flatMap((line, i) => (/^these spells can come from\b/.test(line) ? [`${lines[i - 1] || ""} ${line}`] : [line]));

/**
 * The picks of a text: [{count, filter, isPrepared}]. `filter` is one of the data, such as "level=0|class=cleric;wizard". `own` is the
 * name of the class of the feature: a pick from only its own list belongs to the spellcasting of the class.
 */
export function spellListPicks (entries, {own = "", slotLevel = 0} = {}) {
	return blocksOf(null, entries, READING.asWritten).flatMap(({lines: written}) => {
		const lines = joined(written.map(lc));
		return lines.flatMap(line => {
			const found = FORMS.map(form => form.exec(line)?.groups).find(Boolean);
			if (!found || (/^(?:in addition, )?choose\b/.test(line) && !lines.some(one => KEEPS.test(one)))) return [];
			const classes = (found.lists || "").split(/, (?:or |and )?| or | and /).filter(Boolean);
			const levels = levelsOf(found, slotLevel);
			if (!levels.length || (classes.length === 1 && classes[0] === lc(own))) return [];
			if (found.kind.startsWith("spell") && !(found.up || found.upTo) && !lines.some(one => OF_OWN_LEVEL.test(one) || NEEDS_RITUAL.test(one))) return [];
			const filter = [
				`level=${levels.join(";")}`, classes.length ? `class=${classes.join(";")}` : "",
				lines.some(one => NEEDS_RITUAL.test(one)) ? "components & miscellaneous=ritual" : "",
			].filter(Boolean).join("|");
			return [{count: numberOf(found.count) || 1, filter, isPrepared: lines.some(one => IS_PREPARED.test(one))}];
		});
	});
}

const FIXED_LIST = /\bchoose (?:a|one) cantrip from the following list: ([^.]{5,900})[.]/i;
const CANTRIP_OF_SCHOOL = /^you (?:learn|know) (?:a|one) cantrip of your choice from that school[.]$/;
const LATER_OF_SCHOOL = /\bwhen you reach (\d+)(?:st|nd|rd|th) level, choose an? (\d)(?:st|nd|rd|th)-level spell from the same school\b/g;
const SPELL = /\{@spell ([^{}|]+)(?:\|([^{}|]*))?[^{}]*\}/g;

/**
 * The spells that a trait lets the player choose from names in its text, or from one school of magic, as a block in the form of
 * the field `additionalSpells`. Null without such a pick. The text asks for the school, and the player follows it in each pick.
 */
export function traitSpellBlock (entries) {
	const texts = blocksOf(null, entries, READING.asWritten);
	const listed = texts.flatMap(({raw}) => raw).map(text => FIXED_LIST.exec(text)?.[1]).find(Boolean);
	const from = listed ? [...listed.matchAll(SPELL)].map(([, name, source]) => lc(source ? `${name}|${source}` : name)) : [];
	if (from.length > 1) return {known: {_: [{choose: {from, count: 1}}]}};
	const lines = texts.flatMap(({lines: written}) => written.map(lc));
	if (!lines.some(line => CANTRIP_OF_SCHOOL.test(line))) return null;
	const later = lines.flatMap(line => [...line.matchAll(LATER_OF_SCHOOL)]);
	return {
		known: {1: [{choose: "level=0"}]},
		...(later.length ? {innate: Object.fromEntries(later.map(([, at, level]) => [at, {daily: {"1e": [{choose: `level=${level}`}]}}]))} : {}),
	};
}
