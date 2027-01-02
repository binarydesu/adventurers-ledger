// The larger dice that a later feature gives to an earlier one: "When you use the Deductive Intuition benefit of your Mark of
// Detection feat, you can roll 1d6 instead of 1d4", "The damage die of your Hunter's Mark is a d10 rather than a d6".
import {DICE} from "./damage-words.js";
import {firstName, growthFrom, linesOf, namesIn} from "./hit-damage.js";
import {lc} from "../util.js";

const NAME = "(?<of>[a-z][a-z' -]{2,40}?)";
const FORMS = [
	`\\bwhen you use the [a-z' -]{3,40} benefit of your ${NAME} feat, you can roll (?<dice>${DICE}) instead of (?<from>${DICE})\\b`,
	`\\bwhen you use your ${NAME} feature, you roll (?<dice>${DICE}) rather than (?<from>${DICE})\\b`,
	`\\bthe damage die of your ${NAME} is an? (?<dice>${DICE}) (?:rather than|instead of) an? (?<from>${DICE})\\b`,
	`\\byour ${NAME} die becomes an? (?<dice>${DICE})\\b`,
].map(form => new RegExp(form));
const withCount = dice => (dice?.startsWith("d") ? `1${dice}` : dice);

/** What one sentence says: [{of, dice, from}]. Without `from`, every die of the other feature grows. */
function growthIn (name, line) {
	const found = FORMS.map(form => form.exec(line)?.groups).find(Boolean);
	return (found ? [found] : growthFrom(name, line)).map(({of, dice, from}) => ({of, dice: withCount(dice), from: withCount(from) || null}));
}

/** The larger dice that the features give to others: [{of, dice, from}]. `features` have a name and `entries`, the later ones last. */
export const laterDice = features => features.flatMap(({name, entries}) => linesOf(entries).flatMap(line => growthIn(name || "", line)));

const ONE_DIE = new RegExp(`^${DICE}(?![\\d])`);
/** A value such as "1d4" or "1d4+3 fire" of the feature or the spell with these names, with the larger dice. */
export function grownValue (value, names, later) {
	const [dice] = ONE_DIE.exec(String(value)) || [];
	const found = dice && later.findLast(({of, from}) => names.includes(of) && (!from || from === dice));
	return found ? String(value).replace(dice, found.dice) : value;
}

/** The notes of a sheet with the larger dice. `named` are the features of named-features.js. */
export function withLaterDice (notes, named, later) {
	if (!later.length) return notes;
	const names = new Map(named.map(({name, entries}) => [name, [lc(name), firstName(name), ...namesIn(entries)]]));
	return notes.map(note => ({...note, ...(note.value ? {value: grownValue(note.value, names.get(note.name) || [lc(note.name)], later)} : {})}));
}
