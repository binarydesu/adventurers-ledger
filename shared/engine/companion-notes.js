// What the features of the character give to its companions: "The creature adds your proficiency bonus to its weapon damage
// rolls", "Your steel defender gains a +2 bonus to Armor Class". A companion is a stat block that the player adds, and the
// sheet cannot know for which one a feature counts. So the tab of the companions shows the sentences with their numbers,
// and the player decides.
import {allTexts, sentences} from "./feature-text.js";
import {lc} from "../util.js";

const HELPERS = "(?:companions?|beasts?|familiars?|drakes?|homuncul(?:us|i)|servants?|defenders?|steeds?|cannons?|vestiges?|thralls?|minions?"
	+ "|undead|aberrations?|fiends?|pets?)";
const NOT_A_HELPER = "(?!(?:'s)? (?:form|shape|nature|rage|fury|fortitude|master|mastery|spell to|within)\\b)";
/** "your steel defender", "the beast's", "those undead", "any fiends you command" */
const HELPER = new RegExp("\\b(?<!\\bform of )(?:the|your|its|this|that|those|each|any|an?(?= [a-z]+ you (?:control|command)))"
	+ ` (?:[a-z-]+ ){0,2}${HELPERS}\\b${NOT_A_HELPER}`);
/** "The creature adds your proficiency bonus": only in a text in which the character makes or controls it. */
const CREATURE = /^(?:the|each) (?:creature|spirit)(?:'s)? (?:adds?|deals?|gains?|has|hit point maximum|ac|armor class|attacks?|speed)\b/;
const LEAD = /^(?:[^,]{3,80}, ){1,2}(?=(?:the|each) (?:creature|spirit)\b)/;
const MAKES_ONE = /\b(?:animate dead|create undead|summons?|summoned|you (?:create|raise|animate|control))\b/;
/** What the companion gets. */
const VALUE = new RegExp("\\badds? (?:your|the|half|a)\\b|\\bcan add your\\b|\\bbonus\\b(?! action)|\\bextra\\b|\\bincrease[sd]?\\b"
	+ "|\\btemporary hit points\\b|\\bresistance\\b|\\bimmun(?:e|ity)\\b|\\badvantage\\b"
	+ "|\\bcounts? as magical\\b|\\bconsidered magical\\b|\\bspeed equal\\b|\\byour spell attack\\b");
/** The stat block has these values, or the sentence is about damage to such a creature. */
const NOT_FOR_IT = new RegExp([
	/\bin several places\b|\bknown forms\b|\bextra attack\b|\bsaving throw \(dc\b/,
	/\bthe paladin\b|\bstat(?:istics)? ?block\b|\b(?:turns?|sear|destroy) undead\b|\btarget is\b|\bstarts? its turn\b/,
].map(({source}) => source).join("|"));
const MAX_NOTES = 8;

/** The sentences of a text about companions, or an empty list. */
export function companionNotesIn (entries) {
	const lines = allTexts(entries).flatMap(sentences);
	const makesOne = lines.some(line => MAKES_ONE.test(lc(line)));
	return lines.filter(line => {
		const words = lc(line).replace(/[’‘]/g, "'");
		if (!VALUE.test(words) || NOT_FOR_IT.test(words)) return false;
		return HELPER.test(words) || (makesOne && CREATURE.test(words.replace(LEAD, "")));
	}).slice(0, MAX_NOTES);
}

/** The notes of all features: [{name, origin, entries}]. `named` are the features of named-features.js. */
export function companionNotes (named) {
	return named.map(({name, entries, feature}) => ({name, origin: feature.origin || null, entries: companionNotesIn(entries)}))
		.filter(({entries}, i, all) => entries.length && all.findIndex(one => one.entries.join() === entries.join()) === i);
}
