// The ability that the text of a weapon allows for its own attacks: "you can use your Charisma modifier instead of your
// Strength modifier for attack and damage rolls made with the weapon". A sentence with another form gives nothing.
import {ABILITY, abilityOf} from "./ability-words.js";
import {allTexts, sentences} from "./feature-text.js";

const USUAL = "(?:your )?(?:strength|dexterity)(?: modifier)?";
const INSTEAD = `(?:instead of|in place of|rather than) (?:using )?${USUAL}(?: or ${USUAL})?`;
const ITS_ROLLS = "(?:for |on )?(?:the |its |these |those )?(?:attack (?:rolls )?and damage )?rolls";
const THE_WEAPON = "(?:it|(?:this|the)(?: magic)? [a-z' -]{3,40})";
const WITH_IT = `(?: (?:(?:you make |made )?(?:with|using)|of) ${THE_WEAPON})`;
const USE = `you (?:can|may) (?:choose to )?use your (${ABILITY})(?: modifier)?`;
const START = "(?:^|\\b(?:and|with it and) )";
const FORMS = [
	`${START}${USE},? ${INSTEAD},? ${ITS_ROLLS}${WITH_IT}?\\.?$`,
	`${START}${USE},? ${ITS_ROLLS}${WITH_IT}?,? ${INSTEAD}\\.?$`,
	`${START}${USE} ${ITS_ROLLS}${WITH_IT}\\.?$`,
].map(form => new RegExp(form, "i"));
/** "When you make an attack with this weapon, ": each attack of the row. */
const WITH_EACH_ATTACK = new RegExp("^when(?:ever)? (?:you make|making) an? (?:melee |ranged |weapon )*attack(?: roll)? "
	+ `with (?:${THE_WEAPON}|an? [a-z' -]{3,40}), `, "i");
/** Such a sentence allows the ability only at a time, or for some rolls. */
const LIMITED = /\b(?:if|while|when|whenever|until|unless|unarmed|spell|for the next|thrown)\b/i;

/** The abilities, for example ["cha"], from the entries of an item in the words of a feature. */
export function weaponAbilities (entries) {
	const lines = allTexts(entries).flatMap(text => sentences(text))
		.map(line => line.replace(WITH_EACH_ATTACK, ""))
		.filter(line => !LIMITED.test(line));
	return [...new Set(lines.flatMap(line => FORMS.map(form => form.exec(line)?.[1])).filter(Boolean).map(abilityOf))];
}
