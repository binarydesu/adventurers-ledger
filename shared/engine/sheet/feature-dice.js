// The dice of the features on the sheet: the ones with a name of their own beside the class dice, and the extra damage of
// a hit. Both need the finished sheet, because an amount can be "your Charisma modifier".
import {hitDamage, namedDice} from "../hit-damage.js";
import {aboutFeature} from "../text-numbers.js";
import {lc} from "../../util.js";

/**
 * Sets `classDice`, `textOwner` and `hitDamage` of a sheet. `named` are the features of named-features.js, and `ownerOf()`
 * gives the values for text-numbers.js. The dice come first, because a text can name them. `isInRow`: the feature has a row
 * in "Actions", which shows the numbers of its text already.
 */
export function addFeatureDice (sheet, named, ownerOf) {
	const levels = {owner: {classes: sheet.classes, level: sheet.totalLevel}};
	const isKnown = name => sheet.classDice.some(die => lc(die.name) === lc(name));
	const dice = namedDice(named, ({origin, classKey}) => ({...levels, classKey: origin?.classKey || classKey || null}));
	// The table of the bard calls it "Bardic Die".
	const isNew = ({name}) => !isKnown(name) && !isKnown(name.replace(/ Inspiration Die$/, " Die"));
	sheet.classDice = [...sheet.classDice, ...dice.filter(isNew).map(die => ({...die, dice: true, damage: true}))];
	sheet.textOwner = ownerOf();
	const inRows = new Set(sheet.actions.rows.filter(row => !row.spell).map(row => row.name));
	// A switch for a state adds its damage to the attacks.
	const inStates = new Set((sheet.states || []).filter(({changes}) => changes.some(({target}) => target === "damage")).map(({name}) => lc(name)));
	const slotLevel = sheet.spellcasting.pact?.level || 1;
	const found = hitDamage(named, feature => ({...aboutFeature(feature, sheet), slotLevel}), name => isKnown(name) || inStates.has(lc(name)));
	sheet.hitDamage = found.map(one => ({...one, isInRow: inRows.has(one.name)}));
}
