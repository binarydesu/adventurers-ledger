// What a text adds to a roll of damage or healing at a moment, or to the dice of it: "roll a d6, and you gain a bonus to one damage or healing roll
// of the spell equal to the number rolled", "you can roll one additional damage die", "you can roll 1d8 and use the number rolled instead of
// expending a Superiority Die". The sheet shows it with the number of this character. moment-bonuses.js has the bonuses to checks, attacks and saves.
import {MAX_DEPTH, NOT_ABOUT_FEATURE, sentences} from "./feature-text.js";
import {plain, timeIn} from "./moment-values.js";
import {amountIn} from "./text-numbers.js";
import {lc} from "../util.js";

const DIE = "(?:an? )?(?<die>\\d?d\\d+)";
const ROLL = "one (?:damage or healing|damage|healing) roll of [a-z ]{3,30}?spell";
const withCount = die => (die.startsWith("d") ? `1${die}` : die);
/** "your Intelligence modifier" -> "+3" */
const numberOf = (words, about) => {
	const number = amountIn(lc(words), about);
	return number && /^\+?\d/.test(number) ? number.replace(/^(?=\d)/, "+") : null;
};

/** [target, form, (groups, about) => the words of the value, or null]. A form can go over two sentences. */
const FORMS = [
	// "you gain a bonus to one roll of the spell. That roll must restore Hit Points or ... The bonus equals your Intelligence modifier"
	["damage", "\\byou gain a bonus to (?<what>one roll of the spell)\\. That roll must (?<must>[^.]{5,140}?)(?:,? and|\\.) "
		+ "the bonus equals (?<amount>your [a-z ]{5,40})\\b",
		({what, must, amount}, about) => numberOf(amount, about) && `${numberOf(amount, about)} to ${what}, which must ${must}`],
	["damage", `\\broll ${DIE}, and you gain a bonus to (?<what>${ROLL}) equal to the number rolled`, ({die, what}) => `+${withCount(die)} to ${what}`],
	["damage", `\\broll ${DIE}, and you gain a bonus equal to the number rolled to (?<what>${ROLL})`, ({die, what}) => `+${withCount(die)} to ${what}`],
	["save", `\\broll ${DIE} and subtract the number rolled from (?<what>the target's [^.]{5,80})`, ({die, what}) => `−${withCount(die)} to ${what}`],
	["damage", "\\b(?:you can )?roll (?<count>one|two) additional (?<what>(?:weapon )?damage (?:die|dice))\\b", ({count, what}) => `${count} more ${what}`],
	["damage", "\\bthe weapon deals (?<count>one|two) additional (?<what>die|dice) of damage\\b", ({count, what}) => `${count} more damage ${what}`],
	["save", "\\b(?<what>reroll it) with a bonus equal to (?<amount>your [a-z ]{5,30}?) bonus\\b",
		({what, amount}, about) => numberOf(`${amount} bonus`, about) && `${what} with ${numberOf(`${amount} bonus`, about)}`],
	["hp", "\\bincrease the amount of hit points restored by a number equal to a roll of (?<what>the [a-z ]{3,30} die)\\b",
		({what}) => `the roll of ${what} as more hit points`],
	["hp", "\\bregains additional hit points[^.]{0,40}\\. The additional hit points equal (?<what>\\d plus the spell slot's level)\\b",
		({what}) => `${what} more hit points`],
	// Divine Smite: "The extra damage is 2d8 for a 1st-level spell slot, plus 1d8 for each spell level higher than 1st, to a maximum of 5d8."
	["damage", "\\bthe (?:extra|additional) damage is (?<what>\\d{0,2}d\\d{1,2} for (?:an?|each) [^.]{5,160})", ({what}) => `extra damage of ${what}`],
	["damage", "\\byou can (?<what>(?:roll|reroll) the (?:weapon's |attack's )?damage dice(?: twice)?,? and use either (?:roll|total))\\b", ({what}) => what],
	["dice", `\\byou can roll ${DIE} and use (?:it|the number rolled) (?:instead|in place) of (?<what>expending an? [a-z ]{3,40} die)\\b`,
		({die, what}) => `${withCount(die)} instead of ${what}`],
].map(([target, form, read]) => [target, new RegExp(form, "i"), read]);

/** "Starting at 6th level, when you": the sheet has the feature only from this level on. */
const OPENING = /^(?:starting|beginning) at [^,]{3,20}, /i;

/** The paragraphs of the entries. */
function textsIn (node, depth = 0) {
	if (depth > MAX_DEPTH) return [];
	return [node].flat().flatMap(entry => {
		if (typeof entry === "string") return [entry];
		if (!entry || NOT_ABOUT_FEATURE.includes(entry.type)) return [];
		return textsIn(entry.entries ?? entry.items ?? entry.entry ?? [], depth + 1);
	});
}

/** The extras in the entries of a feature, as notes of the sheet: [{targets, kind: "gets", value, condition}]. `about` is the one of text-numbers.js. */
export function rollExtrasIn (entries, about) {
	if (!Array.isArray(entries)) return [];
	const notes = textsIn(entries).flatMap(text => {
		const lines = sentences(text).map(line => plain(line).replace(OPENING, ""));
		return lines.flatMap((line, i) => {
			const words = `${line}. ${lines[i + 1] || ""}. ${lines[i + 2] || ""}`;
			return FORMS.flatMap(([target, form, read]) => {
				const match = form.exec(words);
				if (!match || match.index >= line.length) return [];
				const value = read(match.groups, about);
				const condition = timeIn(line.slice(0, match.index), lines.slice(Math.max(0, i - 2), i).reverse(), "");
				return value && condition ? [{targets: [target], kind: "gets", value, condition}] : [];
			});
		});
	});
	return [...new Map(notes.map(note => [note.value, note])).values()];
}
