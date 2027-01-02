// The increases of ability scores that stand only in a text, and their maximum.
import {ABILITY as ABILITY_NAMES, abilityOf} from "./ability-words.js";
import {allTexts, sentences} from "./feature-text.js";
import {numberOf} from "./number-words.js";
import {ABILITIES, lc} from "../util.js";

const LEVEL_OF = "(?:(?:(?:starting|beginning) )?at (\\d+)(?:st|nd|rd|th) level,? )?";
const SCORES = `your ((?:${ABILITY_NAMES})(?:(?:, | and |, and )(?:${ABILITY_NAMES}))*)(?: ability)? scores?(?: each| both)? increases? by (\\w+)(?: points)?`;
const NEW_MAXIMUM = "your maximum for (?:(?:this|that|those|these)(?: ability)? scores?|[a-z]+) is now (\\d+)";
/** "Your Strength and Constitution scores increase by 4, to a maximum of 25.", also with the maximum behind it. */
const SCORES_AND_MAXIMUM = new RegExp(
	`^${LEVEL_OF}${SCORES}(?:,? ?(?:(?:up )?to a maximum of|but can(?:'t|not) increase above) (\\d+)(?: in this way)?|[,;]? and ${NEW_MAXIMUM})\\.$`, "i",
);
const SCORES_ONLY = new RegExp(`^${LEVEL_OF}${SCORES}\\.$`, "i");
const MAXIMUM_ONLY = new RegExp(`^(?:${NEW_MAXIMUM.replace("your", "(?:your|the)")}`
	+ `|(?:your (?:${ABILITY_NAMES}) score can(?:not|'t)|neither score can) exceed (\\d+) with this feature)\\.$`, "i");

/** "You gain the following features:", and nothing before it says that the list ends after a time. */
const OPENS_LIST = /^(?![^]*\b(?:while|until|when|choose|minutes?|hours?|rounds?|action)\b)[^]*\byou (?:gain|have) the following (?:features|benefits|traits)[.:]$/i;
/** The texts of an entry outside of named blocks, with the points of a list that always count. */
function ownLines (entries) {
	const isOpen = at => typeof entries[at] === "string" && OPENS_LIST.test(entries[at].trim());
	return entries.flatMap((entry, i) => {
		if (/^ability score (?:increase|improvement)s?\.?$/i.test(entry?.name || "")) return entry.entries || [];
		if (!isOpen(i - 1)) return [entry];
		if (entry?.type === "list") return entry.items;
		const isOfBlocks = entry?.type === "entries" && !entry.name && Array.isArray(entry.entries);
		return isOfBlocks ? entry.entries.flatMap(block => (block?.type === "entries" && Array.isArray(block.entries) ? block.entries : [block])) : [entry];
	}).filter(entry => typeof entry === "string");
}

/** "Choose Strength or Dexterity. Your Intelligence and the chosen ability score increase by 2, to a maximum of 23." */
const AND_CHOSEN = new RegExp(`^your (${ABILITY_NAMES}) and the chosen ability scores? increase by (\\w+), to a maximum of (\\d+)\\.$`, "i");
const CHOOSE_ABILITY = new RegExp(`^choose ((?:${ABILITY_NAMES})(?:(?:, | or |, or )(?:${ABILITY_NAMES}))+)\\.$`, "i");
/** "Pick four Ability Scores. Increase each chosen Ability Score by 2, to a maximum of 25.", "Choose one ability score. You lose 2 points in that ability" */
const CHOOSE_ANY = /^(?:choose|pick) (one|two|three|four|five) ability scores?(?: of your choice)?\.$/i;
const EACH_CHOSEN = /^increase (?:the|each) chosen ability scores? by (\w+), to a maximum of (\d+)\.$/i;
const CHOSEN_LOSES = /^you lose (\w+) points? in (?:that|the chosen) ability\b/i;
/** The change of scores that the player picks from all six. */
function anyChosen (lines) {
	const at = lines.findIndex(line => CHOOSE_ANY.test(line));
	const count = numberOf(CHOOSE_ANY.exec(lines[at])?.[1]);
	const [, more, max] = EACH_CHOSEN.exec(lines[at + 1] || "") || [];
	const [, less] = CHOSEN_LOSES.exec(lines[at + 1] || "") || [];
	if (!count || (!more && !less)) return null;
	return [{...(max ? {max: Number(max)} : {}), choose: {from: [...ABILITIES], count, amount: more ? numberOf(more) : -numberOf(less)}}];
}

/** The increase with scores of the player's choice, in the form of the field `ability` of the data, or null. */
export function chosenIncrease ({ability, entries}) {
	if (ability || !Array.isArray(entries)) return null;
	const lines = ownLines(entries).flatMap(sentences);
	const at = lines.findIndex(line => AND_CHOSEN.test(line));
	const [, names] = CHOOSE_ABILITY.exec(lines[at - 1] || "") || [];
	if (!names) return anyChosen(lines);
	const [, fixed, number, max] = AND_CHOSEN.exec(lines[at]);
	const amount = numberOf(number);
	return [{[abilityOf(fixed)]: amount, max: Number(max), choose: {from: names.match(new RegExp(ABILITY_NAMES, "gi")).map(abilityOf), amount}}];
}

/**
 * The increases of ability scores that a feature of a class gives for good in its own text, as [{amounts: {str: 4}, max}].
 * An increase counts only with its maximum, and only outside of named blocks: those can be options, or end after a time.
 */
export function scoreIncreases ({ability, level, entries}) {
	if (ability || !Array.isArray(entries)) return [];
	return ownLines(entries).flatMap(text => {
		const lines = sentences(text);
		return lines.flatMap((line, i) => {
			const whole = SCORES_AND_MAXIMUM.exec(line);
			const [, from, names, number] = whole || SCORES_ONLY.exec(line) || [];
			const max = Number(whole ? whole[4] || whole[5] : MAXIMUM_ONLY.exec(lines[i + 1] || "")?.slice(1).find(Boolean));
			const amount = numberOf(number);
			if (!amount || !max || (from && Number(from) !== level)) return [];
			const named = names.match(new RegExp(ABILITY_NAMES, "gi")).map(abilityOf);
			return [{amounts: Object.fromEntries(named.map(one => [one, amount])), max}];
		});
	});
}

const ABILITY_BONUS = /^(?:(?:while|when|after) [^,]{1,100}, )?(?:your (strength|dexterity|constitution|intelligence|wisdom|charisma)(?: score)?|one ability score of your choice) increases by (\w+), to a maximum of (\d+)(?=[.,]| while |$)/i;
/** "Your Strength score increases by 4 and can exceed 20, but not 30": it counts on top of the fixed score of a belt. */
const OVER_FIXED_SCORE = /\byour (?:strength|dexterity|constitution|intelligence|wisdom|charisma) score increases by \w+ and can exceed 20, but not (\d+)/i;
/** The maximum of a bonus to an ability score that counts after the fixed scores of other items, or 0. */
export function maximumOverFixed (entries) {
	const line = allTexts(entries).flatMap(sentences).find(text => OVER_FIXED_SCORE.test(text));
	return line ? Number(OVER_FIXED_SCORE.exec(line)[1]) : 0;
}

/**
 * The maximum that the text of an item names for its bonus to an ability score, for example "Your Strength score
 * increases by 2, to a maximum of 20." The data has no field for it. Infinity when no sentence has this form.
 */
export function abilityMaximum (entries, ability, amount) {
	const found = [];
	const readLine = line => {
		const [, name, bonus, maximum] = ABILITY_BONUS.exec(line) || [];
		const isOurs = !name || ABILITIES.find(ab => lc(name).startsWith(ab)) === ability;
		if (maximum && isOurs && numberOf(bonus) === amount) found.push(Number(maximum));
	};
	allTexts(entries).flatMap(sentences).forEach(readLine);
	return found.length ? Math.max(...found) : Infinity;
}
