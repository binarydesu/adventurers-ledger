// The abilities that the texts give in words, and what they add to the dice of a roll, as notes of the sheet. word-values.js and roll-extras.js
// read them.
import {rollExtrasIn} from "../roll-extras.js";
import {aboutFeature} from "../text-numbers.js";
import {wordValuesIn} from "../word-values.js";
import {plainName} from "./moment-notes.js";
import {lc} from "../../util.js";

/** The words of a rule without its signs, to know the same rule again. */
const asKey = words => lc(words).replace(/[^a-z0-9]+/g, " ").trim();

/** Adds the abilities in words. A rule that the sheet names already from the same feature gets no second note. `effects` are the rules that count already. */
export function addWordNotes (sheet, named, effects) {
	const known = sheet.rollNotes || [];
	const saysIt = (name, {value}) => known.some(note => plainName(note.name) === plainName(name) && note.kind === "gets" && (
		asKey(String(note.value)).includes(asKey(value)) || asKey(value).includes(asKey(String(note.value)))));
	// The dice that a critical hit adds stand at the attacks.
	const ofCriticals = effects.filter(({rule}) => rule.criticalDice).map(({named: feature}) => feature);
	const hasDice = name => [sheet.hitDamage, sheet.classDice, ofCriticals].some(list => list.some(one => plainName(one.name) === plainName(name)));
	const notes = named.flatMap(({name, entries, feature}) => {
		const extras = rollExtrasIn(entries, aboutFeature(feature, sheet)).filter(({targets: [target]}) => target !== "damage" || !hasDice(name));
		return [...extras, ...wordValuesIn(entries)].filter(note => !saysIt(name, note)).map(note => ({name, ...note}));
	});
	// A species and its lineage have the same trait.
	const all = new Map([...known, ...notes].map(note => [JSON.stringify(note), note]));
	if (all.size) sheet.rollNotes = [...all.values()];
}
