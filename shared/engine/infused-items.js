// What an infusion gives to the one who uses the infused item: "A creature gains a +1 bonus to Armor Class while wearing the infused
// item." The character knows the infusion, but only the player knows whether the item is on this character. So it is a state:
// the text in the words of a state, for the reader in text-states.js.
import {allTexts} from "./feature-text.js";
import {lc} from "../util.js";

const USER = "(?:a creature|the (?:creature|wearer|wielder|holder))";
const USING = "(?:wearing|holding|wielding)(?: \\((?:armor|shield)\\))?";
const WHILE = `while ${USING} (?:or ${USING} )?(?:this|the|these)(?: [a-z]+){1,3}`;
const VERBS = {__proto__: null, gains: "gain", has: "have"};
/** [form, words of a state] */
const IN_STATE = [
	[new RegExp(`\\b${WHILE}, ${USER} (gains|has)\\b`, "gi"), (_, verb) => `You ${VERBS[lc(verb)]}`],
	[new RegExp(`\\b${USER} (gains|has) ([^.]{3,80}?) ${WHILE}(?=[.])`, "gi"), (_, verb, what) => `You ${VERBS[lc(verb)]} ${what}`],
	[new RegExp(`\\b${USER} (gains|has)\\b`, "gi"), (_, verb) => `You ${VERBS[lc(verb)]}`],
	[/\bthe wearer's\b/gi, () => "your"],
	[/(to|using) one of the following ([a-z ]{5,20}), which you choose when you infuse the item:/gi, (_, by, kind) => `${by} one of the following ${kind} of your choice:`],
];
const GROWS = /^The bonus increases to (\+\d) when you reach (\d+)(?:st|nd|rd|th) level in this class\.$/i;

/** Whether an option is an infusion, by the code of its kind in the data. */
export const isInfusion = entry => Array.isArray(entry?.featureType) && entry.featureType.includes("AI");

/** The entries of an infusion in the words of a state, with the bonus of the level of the character in the class. */
export function infusedEntries (entries, level) {
	const texts = allTexts(entries);
	const [, bonus] = texts.map(text => GROWS.exec(text)).find(found => found && level >= Number(found[2])) || [];
	return texts.filter(text => !GROWS.test(text)).map(text => {
		const plain = IN_STATE.reduce((words, [form, to]) => words.replace(form, to), text);
		return bonus ? plain.replace(/(?<=^You gain a )\+\d(?= bonus\b)/, bonus) : plain;
	});
}
